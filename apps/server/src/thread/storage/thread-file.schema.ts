import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { createInsertSchema, createSelectSchema } from 'drizzle-zod';
import type { z } from 'zod';

import { thread } from './thread.schema.ts';

export const threadFile = sqliteTable(
  'thread_files',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    threadId: text('thread_id')
      .notNull()
      .references(() => thread.id, { onDelete: 'cascade' }),
    // Where what is in it is, in the folder of all files. The server makes it, and no client gets it.
    key: text('key').notNull().unique(),
    filename: text('filename').notNull(),
    contentType: text('content_type').notNull(),
    size: integer('size').notNull(),
    // The client's id for the `send` it went with, which the message has too; null while it went with none.
    commandId: text('command_id'),
    // Its place among the files of that message.
    position: integer('position').notNull().default(0),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date())
  },
  (table) => [index('thread_files_thread_id_idx').on(table.threadId)]
);

export const selectThreadFileSchema = createSelectSchema(threadFile);
export const createThreadFileInputSchema = createInsertSchema(threadFile)
  .pick({ threadId: true, key: true, filename: true, contentType: true, size: true })
  .strict();

/** A file of a thread, as it is saved. What is in it is on the disk. */
export type ThreadFileModel = z.infer<typeof selectThreadFileSchema>;
export type CreateThreadFileInput = z.infer<typeof createThreadFileInputSchema>;
