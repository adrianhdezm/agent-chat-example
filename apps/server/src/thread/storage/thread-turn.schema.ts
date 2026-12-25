import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { createInsertSchema, createSelectSchema } from 'drizzle-zod';
import type { z } from 'zod';

import type { TurnOutcome } from '@cortex/protocol';

import { thread } from './thread.schema.ts';

export const threadTurn = sqliteTable(
  'thread_turns',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    threadId: text('thread_id')
      .notNull()
      .references(() => thread.id, { onDelete: 'cascade' }),
    // Its place among everything kept of the thread, messages, turns and tool calls alike, as the thread's `last_seq` gave it.
    seq: integer('seq').notNull(),
    outcome: text('outcome', {
      enum: ['completed', 'stopped', 'failed', 'interrupted'] as const satisfies readonly TurnOutcome[]
    }).notNull(),
    durationMs: integer('duration_ms').notNull(),
    inputTokens: integer('input_tokens').notNull(),
    cachedInputTokens: integer('cached_input_tokens').notNull(),
    // None for a turn from before they were counted: they are only in its `input_tokens`.
    cacheWriteInputTokens: integer('cache_write_input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull(),
    endedAt: integer('ended_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date())
  },
  (table) => [uniqueIndex('thread_turns_thread_id_seq_idx').on(table.threadId, table.seq)]
);

export const selectThreadTurnSchema = createSelectSchema(threadTurn);
export const createThreadTurnInputSchema = createInsertSchema(threadTurn)
  .pick({
    threadId: true,
    outcome: true,
    durationMs: true,
    inputTokens: true,
    cachedInputTokens: true,
    cacheWriteInputTokens: true,
    outputTokens: true
  })
  // Said for every turn, although the column has a default for the older ones.
  .required({ cacheWriteInputTokens: true })
  .strict();

/** A turn of a thread, as it is saved. */
export type ThreadTurnModel = z.infer<typeof selectThreadTurnSchema>;
export type CreateThreadTurnInput = z.infer<typeof createThreadTurnInputSchema>;
