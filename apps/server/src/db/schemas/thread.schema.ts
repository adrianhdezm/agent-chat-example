import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { createInsertSchema, createSelectSchema, createUpdateSchema } from 'drizzle-zod';
import { z } from 'zod';

import type { HarnessId } from '@cortex/protocol';

import { BUILT_IN_AGENT_ID } from './agent.schema.ts';

export const thread = sqliteTable('threads', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  title: text('title').notNull(),
  hasOwnTitle: integer('has_own_title', { mode: 'boolean' }).notNull(),
  // Its agent, copied as the thread begins: the agent can change, and the thread goes on with this one.
  agentId: text('agent_id').notNull().default(BUILT_IN_AGENT_ID.claude),
  agentName: text('agent_name').notNull().default('Claude'),
  harness: text('harness', { enum: ['claude', 'codex'] as const satisfies readonly HarnessId[] })
    .notNull()
    .default('claude'),
  model: text('model'),
  instructions: text('instructions').notNull().default(''),
  canWrite: integer('can_write', { mode: 'boolean' }).notNull().default(true),
  // Null for one that began before there were environments.
  environmentId: text('environment_id'),
  environmentName: text('environment_name'),
  // What its agent is told of the environment, as it was when the thread began.
  environmentText: text('environment_text').notNull().default(''),
  // The branch its working copy starts on; null for a new one.
  startBranch: text('start_branch'),
  // Made after its first message, in an environment with repositories, or that of a thread it was put beside.
  workingCopyId: text('working_copy_id'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date()),
  lastSeenAt: integer('last_seen_at', { mode: 'timestamp_ms' }),
  lastFinishedAt: integer('last_finished_at', { mode: 'timestamp_ms' }),
  activeTurnStartedAt: integer('active_turn_started_at', { mode: 'timestamp_ms' }),
  inputTokens: integer('input_tokens').notNull().default(0),
  cachedInputTokens: integer('cached_input_tokens').notNull().default(0),
  outputTokens: integer('output_tokens').notNull().default(0)
});

export const selectThreadSchema = createSelectSchema(thread);
export const threadIdInputSchema = z.strictObject({ id: z.uuid() });
export const createThreadInputSchema = createInsertSchema(thread, { title: z.string().min(1).max(200) })
  .pick({
    title: true,
    hasOwnTitle: true,
    agentId: true,
    agentName: true,
    harness: true,
    model: true,
    instructions: true,
    canWrite: true,
    environmentId: true,
    environmentName: true,
    environmentText: true,
    workingCopyId: true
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
    instructions: true,
    canWrite: true,
    environmentId: true,
    environmentName: true,
    environmentText: true,
    startBranch: true,
    workingCopyId: true,
    updatedAt: true,
    lastSeenAt: true,
    lastFinishedAt: true,
    activeTurnStartedAt: true
  })
  .extend({ id: z.uuid() })
  .strict();

export type ThreadRow = z.infer<typeof selectThreadSchema>;
export type ThreadIdInput = z.infer<typeof threadIdInputSchema>;
export type CreateThreadInput = z.infer<typeof createThreadInputSchema>;
/** What a thread has of its agent, besides whether it can write: that stays when another agent takes over. */
export type ThreadAgentInput = Pick<CreateThreadInput, 'agentId' | 'agentName' | 'harness' | 'model' | 'instructions'>;
export type ThreadOfAgentInput = Pick<ThreadRow, 'agentId' | 'harness'>;
export type UpdateThreadInput = z.infer<typeof updateThreadInputSchema>;
