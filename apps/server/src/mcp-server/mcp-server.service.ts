import type { McpServer, McpServerChanges, NewMcpServer } from '@cortex/protocol';

import type { DbClient } from '../platform/database/client.ts';
import { ConflictError } from '../platform/errors/conflict.error.ts';
import { NotFoundError } from '../platform/errors/not-found.error.ts';
import { Emitter } from '../platform/lib/emitter.ts';
import type { SecretBox } from '../platform/lib/secret-box.ts';
import { McpServerTokenDao } from './storage/mcp-server-token.dao.ts';
import { McpServerDao } from './storage/mcp-server.dao.ts';
import { toMcpServer } from './storage/mcp-server.mapper.ts';
import type { McpServerModel } from './storage/mcp-server.schema.ts';

/** What the MCP servers are kept with. */
export interface McpServerServiceOptions {
  /** What encrypts the tokens; `null` when there is no key, and then no token is saved or read. */
  readonly secretBox: SecretBox | null;
}

/**
 * The MCP servers there are: the only way to read or change one. A token comes in and is encrypted before it is saved, for its server
 * and the address it was given for, and nothing here gives it back. It tells who shows the servers of each change.
 */
export class McpServerService {
  readonly #mcpServerDao: McpServerDao;
  readonly #mcpServerTokenDao: McpServerTokenDao;
  readonly #secretBox: SecretBox | null;
  readonly #changes = new Emitter();

  constructor(db: DbClient, { secretBox }: McpServerServiceOptions) {
    this.#mcpServerDao = new McpServerDao(db);
    this.#mcpServerTokenDao = new McpServerTokenDao(db);
    this.#secretBox = secretBox;
  }

  /** Calls the listener when a server is created, changed or deleted. */
  onMcpServersChange(listener: () => void): void {
    this.#changes.on(listener);
  }

  /** Every server, by name. */
  list(): McpServer[] {
    return this.#mcpServerDao.listAll().map((server) => this.#told(server));
  }

  /** Throws `ConflictError` when another server has its name, or when its token cannot be encrypted. */
  create({ name, url, token }: NewMcpServer): McpServer {
    this.#requireFreeName(name);
    const id = crypto.randomUUID();
    const sealedToken = token === null ? null : this.#seal(token, { id, url });
    const created = this.#mcpServerDao.create({ id, name, url, sealedToken });
    this.#changes.emit();
    return this.#told(created);
  }

  /**
   * Changes the server. Its token is deleted when the address changes and no other comes with it. Throws `NotFoundError` when there is
   * no such server, and `ConflictError` for a name another has or a token that cannot be encrypted.
   */
  update(id: string, { name, url, token }: McpServerChanges): McpServer {
    const saved = this.#require(id);
    const next = { id, name: name ?? saved.name, url: url ?? saved.url };
    const isRenamed = next.name !== saved.name;
    const isMoved = next.url !== saved.url;
    if (!isRenamed && !isMoved && token === undefined) {
      return this.#told(saved);
    }
    // Everything that can refuse comes before anything is changed.
    if (isRenamed) {
      this.#requireFreeName(next.name);
    }
    // A move deletes the token, as a `null` does; `undefined` leaves it as it is.
    const given = token === undefined && isMoved ? null : token;
    const sealedToken = typeof given === 'string' ? this.#seal(given, next) : given;
    const changed = this.#mcpServerDao.update({ ...next, sealedToken });
    this.#changes.emit();
    return this.#told(changed);
  }

  /** Deletes the server with its token. Throws `NotFoundError` when there is no such server. */
  delete(id: string): void {
    this.#mcpServerDao.delete({ id });
    this.#changes.emit();
  }

  /** The server as its clients are told of it. A token that does not open, as when the key was lost, is none. */
  #told(server: McpServerModel): McpServer {
    const saved = this.#mcpServerTokenDao.get({ mcpServerId: server.id });
    const token = saved && this.#secretBox?.open(saved.sealed, this.#placeOf(server));
    return toMcpServer(server, typeof token === 'string');
  }

  #seal(token: string, server: Pick<McpServerModel, 'id' | 'url'>): string {
    if (!this.#secretBox) {
      throw new ConflictError('The token cannot be encrypted, so it was not saved. The log of Cortex says what is wrong with its key');
    }
    return this.#secretBox.seal(token, this.#placeOf(server));
  }

  /** What a token is encrypted for: one that is copied to another server, or whose server has another address, does not open. */
  #placeOf({ id, url }: Pick<McpServerModel, 'id' | 'url'>): string {
    return JSON.stringify(['mcp-server-token', id, url]);
  }

  #require(id: string): McpServerModel {
    const server = this.#mcpServerDao.get({ id });
    if (!server) {
      throw new NotFoundError('MCP server', id);
    }
    return server;
  }

  #requireFreeName(name: string): void {
    const holder = this.#mcpServerDao.getByName({ name });
    if (holder) {
      throw new ConflictError(`There is already an MCP server named ${holder.name}`);
    }
  }
}
