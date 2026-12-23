import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { type Json, createInsertSchema, createSelectSchema } from 'drizzle-zod';
import type { z } from 'zod';

import type { ThreadMessage } from '@cortex/protocol';

import { thread } from './thread.schema.ts';

export const threadMessage = sqliteTable(
  'thread_messages',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    threadId: text('thread_id')
      .notNull()
      .references(() => thread.id, { onDelete: 'cascade' }),
    // Its place among everything kept of the thread, messages, turns and tool calls alike, as the thread's `last_seq` gave it.
    seq: integer('seq').notNull(),
    role: text('role', { enum: ['user', 'assistant'] as const satisfies readonly ThreadMessage['role'][] }).notNull(),
    content: text('content').notNull(),
    // The client's id for the `send` that said it; null for what the agent said.
    commandId: text('command_id'),
    // The model the turn of a message of the user's runs on, by name; null for what the agent said, and for one no turn answered.
    model: text('model'),
    // The effort that turn's model works with; null with no model, and for a model that takes none.
    effort: text('effort'),
    // What continued the agent's session as the turn of a message of the user's started, for a rewind to that message to go back
    // to; null when nothing did, and once that session is forgotten.
    sessionBefore: text('session_before', { mode: 'json' }).$type<Json>(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date())
  },
  (table) => [uniqueIndex('thread_messages_thread_id_seq_idx').on(table.threadId, table.seq)]
);

export const selectThreadMessageSchema = createSelectSchema(threadMessage);
export const createThreadMessageInputSchema = createInsertSchema(threadMessage)
  .pick({ threadId: true, role: true, content: true, commandId: true, model: true, effort: true, sessionBefore: true })
  .strict();

/** A message of a thread, as it is saved. */
export type ThreadMessageModel = z.infer<typeof selectThreadMessageSchema>;
export type CreateThreadMessageInput = z.infer<typeof createThreadMessageInputSchema>;
