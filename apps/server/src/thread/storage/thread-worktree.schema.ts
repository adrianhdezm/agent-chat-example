import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { createInsertSchema, createSelectSchema } from 'drizzle-zod';
import type { z } from 'zod';

export const threadWorktree = sqliteTable(
  'thread_worktrees',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    // Held to no thread: the row says what is to be taken out of the repository still, once its thread is gone.
    threadId: text('thread_id').notNull(),
    name: text('name').notNull(),
    // The repository it is of, which the project can let go of while the thread goes on.
    repositoryFolder: text('repository_folder').notNull(),
    folder: text('folder').notNull(),
    branch: text('branch').notNull(),
    // The commit it began at, which what the thread changed is compared with; null for one made before this was kept.
    startCommit: text('start_commit'),
    // What it was set up with, which the repository can have another of since.
    setupCommand: text('setup_command'),
    // Not while it is being made: one that is found so later was cut short.
    isReady: integer('is_ready', { mode: 'boolean' }).notNull().default(false)
  },
  (table) => [uniqueIndex('thread_worktrees_thread_id_name_idx').on(table.threadId, table.name)]
);

export const selectThreadWorktreeSchema = createSelectSchema(threadWorktree);
export const createThreadWorktreeInputSchema = createInsertSchema(threadWorktree).omit({ id: true, isReady: true }).strict();

/** A worktree a thread has of a repository, as it is saved. */
export type ThreadWorktreeModel = z.infer<typeof selectThreadWorktreeSchema>;
export type CreateThreadWorktreeInput = z.infer<typeof createThreadWorktreeInputSchema>;
