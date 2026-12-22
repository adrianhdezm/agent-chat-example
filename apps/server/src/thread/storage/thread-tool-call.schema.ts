import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { createInsertSchema, createSelectSchema } from 'drizzle-zod';
import type { z } from 'zod';

import { type ToolCallStatus, type ToolInput, toolInputSchema } from '@cortex/protocol';

import { thread } from './thread.schema.ts';

export const threadToolCall = sqliteTable(
  'thread_tool_calls',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    threadId: text('thread_id')
      .notNull()
      .references(() => thread.id, { onDelete: 'cascade' }),
    // Its place among everything kept of the thread, messages, turns and tool calls alike, as the thread's `last_seq` gave it.
    seq: integer('seq').notNull(),
    toolUseId: text('tool_use_id').notNull(),
    toolName: text('tool_name').notNull(),
    nativeToolName: text('native_tool_name').notNull(),
    toolInput: text('tool_input', { mode: 'json' }).$type<ToolInput>().notNull(),
    status: text('status', { enum: ['running', 'done', 'failed'] as const satisfies readonly ToolCallStatus[] })
      .notNull()
      .default('running'),
    startedAt: integer('started_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date())
  },
  (table) => [uniqueIndex('thread_tool_calls_thread_id_seq_idx').on(table.threadId, table.seq)]
);

export const selectThreadToolCallSchema = createSelectSchema(threadToolCall, { toolInput: toolInputSchema });
export const createThreadToolCallInputSchema = createInsertSchema(threadToolCall, { toolInput: toolInputSchema })
  .pick({ threadId: true, toolUseId: true, toolName: true, nativeToolName: true, toolInput: true })
  .strict();

/** A tool call of a thread, as it is saved. */
export type ThreadToolCallModel = z.infer<typeof selectThreadToolCallSchema>;
export type CreateThreadToolCallInput = z.infer<typeof createThreadToolCallInputSchema>;

/** How a call that has started ended. */
export interface FinishThreadToolCallInput {
  readonly threadId: string;
  readonly toolUseId: string;
  readonly isError: boolean;
}
