import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { type Json, createInsertSchema, createSelectSchema, createUpdateSchema } from 'drizzle-zod';
import { z } from 'zod';

import type { HarnessId } from '@cortex/protocol';

import { BUILT_IN_AGENT_ID } from '../../agent/agent.constants.ts';

export const thread = sqliteTable('threads', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  title: text('title').notNull(),
  hasOwnTitle: integer('has_own_title', { mode: 'boolean' }).notNull(),
  // The project it is in; null for none. That is another domain's, so nothing here holds it to the projects there are: `ThreadService` does.
  projectId: text('project_id'),
  // Its agent, copied as the thread begins: the agent can change, and the thread goes on with this one.
  agentId: text('agent_id').notNull().default(BUILT_IN_AGENT_ID.claude),
  agentName: text('agent_name').notNull().default('Claude'),
  harness: text('harness', { enum: ['claude', 'codex'] as const satisfies readonly HarnessId[] })
    .notNull()
    .default('claude'),
  model: text('model'),
  effort: text('effort'),
  instructions: text('instructions').notNull().default(''),
  createdAt: integer('created_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date()),
  lastSeenAt: integer('last_seen_at', { mode: 'timestamp_ms' }),
  lastFinishedAt: integer('last_finished_at', { mode: 'timestamp_ms' }),
  // Once an agent has started in it. From then on it has the repositories it has, and what was said before is known to an agent, or forgotten.
  hasBegun: integer('has_begun', { mode: 'boolean' }).notNull().default(false),
  activeTurnStartedAt: integer('active_turn_started_at', { mode: 'timestamp_ms' }),
  inputTokens: integer('input_tokens').notNull().default(0),
  cachedInputTokens: integer('cached_input_tokens').notNull().default(0),
  cacheWriteInputTokens: integer('cache_write_input_tokens').notNull().default(0),
  outputTokens: integer('output_tokens').notNull().default(0),
  // The `seq` of the last message, turn or tool call kept of it.
  lastSeq: integer('last_seq').notNull().default(0)
});

export const selectThreadSchema = createSelectSchema(thread);
export const threadIdInputSchema = z.strictObject({ id: z.uuid() });
export const createThreadInputSchema = createInsertSchema(thread, { title: z.string().min(1).max(200) })
  .pick({
    title: true,
    hasOwnTitle: true,
    projectId: true,
    agentId: true,
    agentName: true,
    harness: true,
    model: true,
    effort: true,
    instructions: true
  })
  .strict();
export const updateThreadInputSchema = createUpdateSchema(thread, { title: z.string().min(1).max(200).optional() })
  .pick({
    title: true,
    hasOwnTitle: true,
    agentId: true,
    agentName: true,
    harness: true,
    model: true,
    effort: true,
    instructions: true,
    updatedAt: true,
    lastSeenAt: true,
    lastFinishedAt: true,
    hasBegun: true,
    activeTurnStartedAt: true
  })
  .extend({ id: z.uuid() })
  .strict();

/** A thread, as it is saved. */
export type ThreadModel = z.infer<typeof selectThreadSchema>;
export type ThreadIdInput = z.infer<typeof threadIdInputSchema>;
export type CreateThreadInput = z.infer<typeof createThreadInputSchema>;
/** What a thread has of its agent. */
export type ThreadAgentInput = Pick<CreateThreadInput, 'agentId' | 'agentName' | 'harness' | 'model' | 'effort' | 'instructions'>;
export type ThreadOfAgentInput = Pick<ThreadModel, 'agentId' | 'harness'>;
export type UpdateThreadInput = z.infer<typeof updateThreadInputSchema>;

/** Where a thread is rewound to: the `seq` it loses everything from, and what continued its agent's session then, when something did. */
export interface RewindThreadInput {
  readonly id: string;
  readonly seq: number;
  readonly sessionBefore: Json | null;
}
