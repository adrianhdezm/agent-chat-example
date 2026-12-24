import { eq } from 'drizzle-orm';

import type { DbClient } from '../../platform/database/client.ts';
import { type McpServerTokenModel, mcpServerToken } from './mcp-server-token.schema.ts';

type Transaction = Parameters<Parameters<DbClient['transaction']>[0]>[0];

/** The token of each MCP server that has one, encrypted. It goes with its server, and only `McpServerDao` writes one. */
export class McpServerTokenDao {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  /** Keeps the token in place of the one before, or with `null` deletes it, in the transaction that changes its server. */
  static save(tx: Transaction, mcpServerId: string, sealed: string | null): void {
    if (sealed === null) {
      tx.delete(mcpServerToken).where(eq(mcpServerToken.mcpServerId, mcpServerId)).run();
      return;
    }
    const token = { sealed, updatedAt: new Date() };
    tx.insert(mcpServerToken)
      .values({ mcpServerId, ...token })
      .onConflictDoUpdate({ target: mcpServerToken.mcpServerId, set: token })
      .run();
  }

  get({ mcpServerId }: { readonly mcpServerId: string }): McpServerTokenModel | null {
    return this.#db.select().from(mcpServerToken).where(eq(mcpServerToken.mcpServerId, mcpServerId)).get() ?? null;
  }
}
