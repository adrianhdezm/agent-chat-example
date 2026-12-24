import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { createSelectSchema } from 'drizzle-zod';
import type { z } from 'zod';

import { mcpServer } from './mcp-server.schema.ts';

// Apart from the servers, so that what lists those never holds a token, encrypted as it is.
export const mcpServerToken = sqliteTable('mcp_server_tokens', {
  mcpServerId: text('mcp_server_id')
    .primaryKey()
    .references(() => mcpServer.id, { onDelete: 'cascade' }),
  // As `SecretBox` gives it. The token as it is never comes here.
  sealed: text('sealed').notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date())
});

export const selectMcpServerTokenSchema = createSelectSchema(mcpServerToken);

/** The token of an MCP server, as it is saved: encrypted. */
export type McpServerTokenModel = z.infer<typeof selectMcpServerTokenSchema>;
