import { type McpServer, type McpServerChanges, type McpServerRequest, type NewMcpServer, tokenIdsOf } from '@cortex/protocol';

import type { DbClient } from '../platform/database/client.ts';
import { ConflictError } from '../platform/errors/conflict.error.ts';
import { NotFoundError } from '../platform/errors/not-found.error.ts';
import { Emitter } from '../platform/lib/emitter.ts';
import { McpServerDao } from './storage/mcp-server.dao.ts';
import { toMcpServer } from './storage/mcp-server.mapper.ts';

/** What the server connects the MCP servers to. */
export interface McpServerHooks {
  /** Called with the server's id before it is deleted, while it is still there. If it throws, the server stays. */
  readonly beforeDelete: (mcpServerId: string) => void;
  /** Whether there is a token with that id: a server is sent only tokens there are. */
  readonly hasToken: (tokenId: string) => boolean;
}

/**
 * The MCP servers there are: the only way to read or change one. It tells who shows them of each change. Of the tokens it knows the
 * ids its servers have in their address and headers, and asks the server whether there is one.
 */
export class McpServerService {
  readonly #mcpServerDao: McpServerDao;
  readonly #beforeDelete: McpServerHooks['beforeDelete'];
  readonly #hasToken: McpServerHooks['hasToken'];
  readonly #changes = new Emitter();

  constructor(db: DbClient, { beforeDelete, hasToken }: McpServerHooks) {
    this.#mcpServerDao = new McpServerDao(db);
    this.#beforeDelete = beforeDelete;
    this.#hasToken = hasToken;
  }

  /** Calls the listener when a server is created, changed or deleted. */
  onMcpServersChange(listener: () => void): void {
    this.#changes.on(listener);
  }

  /** Every server, by name. */
  list(): McpServer[] {
    return this.#mcpServerDao.listAll().map(toMcpServer);
  }

  /** The server with that id, or `null` when there is none. */
  find(id: string): McpServer | null {
    const server = this.#mcpServerDao.get({ id });
    return server && toMcpServer(server);
  }

  /** Throws `ConflictError` when another server has its name, or it is sent a token there is not. */
  create(input: NewMcpServer): McpServer {
    this.#requireFreeName(input.name);
    this.#requireTokens(input);
    const created = this.#mcpServerDao.create(input);
    this.#changes.emit();
    return toMcpServer(created);
  }

  /**
   * Changes the server. Another address with no headers beside it takes out those that include a token, which was not meant for there.
   * Throws `NotFoundError` when there is no such server, and `ConflictError` for a name another has or a token there is not.
   */
  update(id: string, { name, url, headers }: McpServerChanges): McpServer {
    const saved = this.#mcpServerDao.get({ id });
    if (!saved) {
      throw new NotFoundError('MCP server', id);
    }
    if (name !== undefined) {
      this.#requireFreeName(name, id);
    }
    this.#requireTokens({ url: url ?? '', headers: headers ?? [] });
    const isMoved = url !== undefined && url !== saved.url;
    const kept = isMoved ? saved.headers.filter(({ tokenId }) => tokenId === null) : saved.headers;
    const changed = this.#mcpServerDao.update({ id, name, url, headers: headers ?? kept });
    this.#changes.emit();
    return toMcpServer(changed);
  }

  /** Throws `NotFoundError` when there is no such server. */
  delete(id: string): void {
    if (!this.find(id)) {
      throw new NotFoundError('MCP server', id);
    }
    this.#beforeDelete(id);
    this.#mcpServerDao.delete({ id });
    this.#changes.emit();
  }

  /**
   * Takes the headers that include a token from every server, as when it is deleted: without it they would say half of what they should.
   * Throws `ConflictError`, and changes nothing, when it is in an address: a server is nowhere without all of its own.
   */
  forgetToken(tokenId: string): void {
    const holders = this.#mcpServerDao.listByToken({ tokenId });
    const addressed = holders.filter(({ url }) => tokenIdsOf({ url, headers: [] }).includes(tokenId));
    if (addressed.length > 0) {
      throw new ConflictError(
        `This token is in the address of ${addressed.map(({ name }) => name).join(', ')}. Take it out of there first.`
      );
    }
    for (const { id, headers } of holders) {
      this.#mcpServerDao.update({ id, headers: headers.filter((header) => header.tokenId !== tokenId) });
    }
    if (holders.length > 0) {
      this.#changes.emit();
    }
  }

  /** Throws unless there is each token the server is sent. */
  #requireTokens(server: McpServerRequest): void {
    if (!tokenIdsOf(server).every((tokenId) => this.#hasToken(tokenId))) {
      throw new ConflictError('One of these tokens is gone. Pick among those there are.');
    }
  }

  #requireFreeName(name: string, ownId?: string): void {
    const holder = this.#mcpServerDao.getByName({ name });
    if (holder && holder.id !== ownId) {
      throw new ConflictError(`There is already an MCP server named ${holder.name}`);
    }
  }
}
