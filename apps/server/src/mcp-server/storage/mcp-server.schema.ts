import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { createInsertSchema, createSelectSchema, createUpdateSchema } from 'drizzle-zod';
import { z } from 'zod';

import { type McpServerHeader, mcpServerHeaderSchema } from '@cortex/protocol';

export const mcpServer = sqliteTable(
  'mcp_servers',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    // Lowercase by its rules, so no two differ only in case.
    name: text('name').notNull(),
    url: text('url').notNull(),
    // In their order. A token in one is there by its id, as in the address. The tokens are another domain's, so nothing here holds them to those there
    // are: `McpServerService` does.
    headers: text('headers', { mode: 'json' }).$type<McpServerHeader[]>().notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date())
  },
  (table) => [uniqueIndex('mcp_servers_name_idx').on(table.name)]
);

export const selectMcpServerSchema = createSelectSchema(mcpServer, { headers: mcpServerHeaderSchema.array() });
export const createMcpServerInputSchema = createInsertSchema(mcpServer, { headers: mcpServerHeaderSchema.array() })
  .pick({ name: true, url: true, headers: true })
  .strict();
export const updateMcpServerInputSchema = createUpdateSchema(mcpServer, { headers: mcpServerHeaderSchema.array().optional() })
  .pick({ name: true, url: true, headers: true })
  .extend({ id: z.uuid() })
  .strict();

/** An MCP server, as it is saved. */
export type McpServerModel = z.infer<typeof selectMcpServerSchema>;
export type CreateMcpServerInput = z.infer<typeof createMcpServerInputSchema>;
export type UpdateMcpServerInput = z.infer<typeof updateMcpServerInputSchema>;
