import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { type Json, createInsertSchema, createSelectSchema } from 'drizzle-zod';
import type { z } from 'zod';

import type { HarnessId } from '@cortex/protocol';

import { thread } from './thread.schema.ts';

export const threadSession = sqliteTable('thread_sessions', {
  threadId: text('thread_id')
    .primaryKey()
    .references(() => thread.id, { onDelete: 'cascade' }),
  harness: text('harness', { enum: ['claude', 'codex'] as const satisfies readonly HarnessId[] }).notNull(),
  resumeState: text('resume_state', { mode: 'json' }).$type<Json>().notNull(),
  // What the session gave at an earlier time, when the thread was rewound to it since: the next session goes back to there. Null
  // again once a session has.
  rewindTo: text('rewind_to', { mode: 'json' }).$type<Json>(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date())
});

export const selectThreadSessionSchema = createSelectSchema(threadSession);
export const saveThreadSessionInputSchema = createInsertSchema(threadSession)
  .pick({ threadId: true, harness: true, resumeState: true })
  .strict();

/** The session a thread can continue, as it is saved. */
export type ThreadSessionModel = z.infer<typeof selectThreadSessionSchema>;
export type SaveThreadSessionInput = z.infer<typeof saveThreadSessionInputSchema>;
