import { sql } from 'drizzle-orm';
import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { createInsertSchema, createSelectSchema, createUpdateSchema } from 'drizzle-zod';
import { z } from 'zod';

import type { HarnessId } from '@cortex/protocol';

export const agent = sqliteTable(
  'agents',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    name: text('name').notNull(),
    harness: text('harness', { enum: ['claude', 'codex'] as const satisfies readonly HarnessId[] }).notNull(),
    model: text('model'),
    // The effort asked of its model; null for the model's own.
    effort: text('effort'),
    instructions: text('instructions').notNull(),
    // The ids of its skills. Those are another domain's, so nothing here holds them to the skills there are: `AgentService` does.
    skillIds: text('skill_ids', { mode: 'json' }).$type<string[]>().notNull().default([]),
    // The ids of its MCP servers, which are another domain's too.
    mcpServerIds: text('mcp_server_ids', { mode: 'json' }).$type<string[]>().notNull().default([]),
    isBuiltIn: integer('is_built_in', { mode: 'boolean' }).notNull().default(false),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date())
  },
  (table) => [uniqueIndex('agents_name_idx').on(sql`lower(${table.name})`)]
);

const idsSchema = z.array(z.uuid());

export const selectAgentSchema = createSelectSchema(agent, { skillIds: idsSchema, mcpServerIds: idsSchema });
export const createAgentInputSchema = createInsertSchema(agent, { skillIds: idsSchema, mcpServerIds: idsSchema })
  .pick({ name: true, harness: true, model: true, effort: true, instructions: true, skillIds: true, mcpServerIds: true })
  .strict();
export const updateAgentInputSchema = createUpdateSchema(agent, { skillIds: idsSchema.optional(), mcpServerIds: idsSchema.optional() })
  .pick({ name: true, harness: true, model: true, effort: true, instructions: true, skillIds: true, mcpServerIds: true })
  .extend({ id: z.uuid() })
  .strict();

/** An agent, as it is saved. */
export type AgentModel = z.infer<typeof selectAgentSchema>;
export type CreateAgentInput = z.infer<typeof createAgentInputSchema>;
export type UpdateAgentInput = z.infer<typeof updateAgentInputSchema>;
