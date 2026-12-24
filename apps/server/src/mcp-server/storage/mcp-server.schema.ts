import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { createInsertSchema, createSelectSchema, createUpdateSchema } from 'drizzle-zod';
import { z } from 'zod';

export const mcpServer = sqliteTable(
  'mcp_servers',
  {
    id: text('id').primaryKey(),
    // Lowercase by its rules, so no two differ only in case.
    name: text('name').notNull(),
    url: text('url').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date())
  },
  (table) => [uniqueIndex('mcp_servers_name_idx').on(table.name)]
);

/** The server's token, encrypted: `null` for none. */
const sealedTokenSchema = z.string().nullable();

export const selectMcpServerSchema = createSelectSchema(mcpServer);
// Its id comes with it: the token is encrypted for that id before anything is saved.
export const createMcpServerInputSchema = createInsertSchema(mcpServer, { id: z.uuid() })
  .pick({ id: true, name: true, url: true })
  .extend({ sealedToken: sealedTokenSchema })
  .strict();
export const updateMcpServerInputSchema = createUpdateSchema(mcpServer)
  .pick({ name: true, url: true })
  .extend({ id: z.uuid(), sealedToken: sealedTokenSchema.optional() })
  .strict();

/** An MCP server, as it is saved. Its token has a table of its own. */
export type McpServerModel = z.infer<typeof selectMcpServerSchema>;
export type CreateMcpServerInput = z.infer<typeof createMcpServerInputSchema>;
export type UpdateMcpServerInput = z.infer<typeof updateMcpServerInputSchema>;
