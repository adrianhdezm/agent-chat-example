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
  .pick({ name: true, harness: true, model: true, effort: true, instructions: true })
  .strict();
export const updateAgentInputSchema = createUpdateSchema(agent)
  .pick({ name: true, harness: true, model: true, effort: true, instructions: true })
  .extend({ id: z.uuid() })
  .strict();

/** An agent, as it is saved. */
export type AgentModel = z.infer<typeof selectAgentSchema>;
export type CreateAgentInput = z.infer<typeof createAgentInputSchema>;
export type UpdateAgentInput = z.infer<typeof updateAgentInputSchema>;
