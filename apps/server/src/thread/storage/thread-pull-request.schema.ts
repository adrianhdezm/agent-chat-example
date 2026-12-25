import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { createInsertSchema, createSelectSchema } from 'drizzle-zod';
import type { z } from 'zod';

import { thread } from './thread.schema.ts';

export const threadPullRequest = sqliteTable(
  'thread_pull_requests',
  {
    // Another proposal in its place has another, so that nobody opens what they have not seen.
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    threadId: text('thread_id')
      .notNull()
      .references(() => thread.id, { onDelete: 'cascade' }),
    // The name of the thread's worktree it is of.
    name: text('name').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    githubName: text('github_name').notNull(),
    base: text('base').notNull(),
    // What an agent proposed is no pull request yet. The others are as GitHub said last.
    state: text('state', { enum: ['proposed', 'draft', 'ready', 'merged', 'closed'] })
      .notNull()
      .default('proposed'),
    // These two once it is opened.
    number: integer('number'),
    url: text('url'),
    // The commit that was pushed last.
    pushedCommit: text('pushed_commit')
  },
  (table) => [index('thread_pull_requests_thread_id_name_idx').on(table.threadId, table.name)]
);

export const selectThreadPullRequestSchema = createSelectSchema(threadPullRequest);
export const createThreadPullRequestInputSchema = createInsertSchema(threadPullRequest)
  .pick({ threadId: true, name: true, title: true, body: true, githubName: true, base: true })
  .strict();

/** A pull request of a thread's, proposed or open, as it is saved. */
export type ThreadPullRequestModel = z.infer<typeof selectThreadPullRequestSchema>;
export type CreateThreadPullRequestInput = z.infer<typeof createThreadPullRequestInputSchema>;
export type UpdateThreadPullRequestInput = Pick<ThreadPullRequestModel, 'id'> &
  Partial<Pick<ThreadPullRequestModel, 'state' | 'number' | 'url' | 'pushedCommit'>>;
