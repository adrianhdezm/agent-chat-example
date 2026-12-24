import { asc, eq } from 'drizzle-orm';

import type { DbClient } from '../../platform/database/client.ts';
import type { Dao, IdInput } from '../../platform/database/dao.interface.ts';
import { NotFoundError } from '../../platform/errors/not-found.error.ts';
import { McpServerTokenDao } from './mcp-server-token.dao.ts';
import { type CreateMcpServerInput, type McpServerModel, type UpdateMcpServerInput, mcpServer } from './mcp-server.schema.ts';

export class McpServerDao implements Dao<McpServerModel, CreateMcpServerInput, UpdateMcpServerInput> {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  get({ id }: IdInput): McpServerModel | null {
    return this.#db.select().from(mcpServer).where(eq(mcpServer.id, id)).get() ?? null;
  }

  /** The server with that name: no two share one. */
  getByName({ name }: { readonly name: string }): McpServerModel | null {
    return this.#db.select().from(mcpServer).where(eq(mcpServer.name, name)).get() ?? null;
  }

  /** Every server, by name. */
  listAll(): McpServerModel[] {
    return this.#db.select().from(mcpServer).orderBy(asc(mcpServer.name)).all();
  }

  /** Adds a server with its token, both or neither. */
  create({ sealedToken, ...input }: CreateMcpServerInput): McpServerModel {
    return this.#db.transaction((tx) => {
      const created = tx.insert(mcpServer).values(input).returning().get();
      McpServerTokenDao.save(tx, created.id, sealedToken);
      return created;
    });
  }

  /** Changes a server and its token together: at no time is a token saved beside an address it is not for. */
  update({ id, sealedToken, ...changes }: UpdateMcpServerInput): McpServerModel {
    return this.#db.transaction((tx) => {
      const [row] = tx
        .update(mcpServer)
        .set({ ...changes, updatedAt: new Date() })
        .where(eq(mcpServer.id, id))
        .returning()
        .all();
      if (!row) {
        throw new NotFoundError('MCP server', id);
      }
      if (sealedToken !== undefined) {
        McpServerTokenDao.save(tx, id, sealedToken);
      }
      return row;
    });
  }

  /** Deletes the server, and its token with it. */
  delete({ id }: IdInput): void {
    const { changes } = this.#db.delete(mcpServer).where(eq(mcpServer.id, id)).run();
    if (changes === 0) {
      throw new NotFoundError('MCP server', id);
    }
  }
}
