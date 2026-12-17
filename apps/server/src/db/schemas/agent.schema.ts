import { sql } from 'drizzle-orm';
import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { createInsertSchema, createSelectSchema, createUpdateSchema } from 'drizzle-zod';
import { z } from 'zod';

import type { HarnessId } from '@cortex/protocol';

/** The agents that are each harness as it is. The migration that made the table added them. */
export const BUILT_IN_AGENT_ID: Record<HarnessId, string> = {
  claude: 'c1a0de00-0000-4000-8000-000000000001',
  codex: 'c0de0000-0000-4000-8000-000000000002'
};

export const agent = sqliteTable(
  'agents',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    name: text('name').notNull(),
    harness: text('harness', { enum: ['claude', 'codex'] as const satisfies readonly HarnessId[] }).notNull(),
    model: text('model'),
    instructions: text('instructions').notNull(),
    canWrite: integer('can_write', { mode: 'boolean' }).notNull().default(true),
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

export const selectAgentSchema = createSelectSchema(agent);
export const createAgentInputSchema = createInsertSchema(agent)
  .pick({ name: true, harness: true, model: true, instructions: true, canWrite: true })
  .strict();
export const updateAgentInputSchema = createUpdateSchema(agent)
  .pick({ name: true, harness: true, model: true, instructions: true, canWrite: true })
  .extend({ id: z.uuid() })
  .strict();

export type AgentRow = z.infer<typeof selectAgentSchema>;
export type CreateAgentInput = z.infer<typeof createAgentInputSchema>;
export type UpdateAgentInput = z.infer<typeof updateAgentInputSchema>;
