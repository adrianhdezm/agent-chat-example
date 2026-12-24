import { asc, eq, or, sql } from 'drizzle-orm';

import type { DbClient } from '../../platform/database/client.ts';
import type { Dao, IdInput } from '../../platform/database/dao.interface.ts';
import { NotFoundError } from '../../platform/errors/not-found.error.ts';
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

  /** The servers that are sent the token, in their address or a header. */
  listByToken({ tokenId }: { readonly tokenId: string }): McpServerModel[] {
    return this.#db
      .select()
      .from(mcpServer)
      .where(
        or(
          sql`instr(${mcpServer.url}, ${`{${tokenId}}`})`,
          sql`exists (select 1 from json_each(${mcpServer.headers}) where json_extract(value, '$.tokenId') = ${tokenId})`
        )
      )
      .all();
  }

  create(input: CreateMcpServerInput): McpServerModel {
    return this.#db.insert(mcpServer).values(input).returning().get();
  }

  update({ id, ...changes }: UpdateMcpServerInput): McpServerModel {
    const [row] = this.#db
      .update(mcpServer)
      .set({ ...changes, updatedAt: new Date() })
      .where(eq(mcpServer.id, id))
      .returning()
      .all();
    if (!row) {
      throw new NotFoundError('MCP server', id);
    }
    return row;
  }

  delete({ id }: IdInput): void {
    const { changes } = this.#db.delete(mcpServer).where(eq(mcpServer.id, id)).run();
    if (changes === 0) {
      throw new NotFoundError('MCP server', id);
    }
  }
}
