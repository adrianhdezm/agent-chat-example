import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { createInsertSchema, createSelectSchema, createUpdateSchema } from 'drizzle-zod';
import { z } from 'zod';

import { type EnvironmentRepository, environmentRepositorySchema } from '@cortex/protocol';

import { environment } from './environment.schema.ts';

/** The files a thread works on: the repositories of its environment, or an empty folder when that has none. Its id names the folder. */
export const workingCopy = sqliteTable('working_copies', {
  id: text('id').primaryKey(),
  environmentId: text('environment_id')
    .notNull()
    .references(() => environment.id),
  // Those it was made with: the environment can have others by now.
  repositories: text('repositories', { mode: 'json' }).$type<EnvironmentRepository[]>().notNull(),
  // As last read: an agent can change it.
  branch: text('branch'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date())
});

const repositories = environmentRepositorySchema.array();

export const selectWorkingCopySchema = createSelectSchema(workingCopy, { repositories });
export const createWorkingCopyInputSchema = createInsertSchema(workingCopy, { repositories })
  .pick({ id: true, environmentId: true, repositories: true, branch: true })
  .strict();
export const updateWorkingCopyInputSchema = createUpdateSchema(workingCopy).pick({ branch: true }).extend({ id: z.uuid() }).strict();

export type WorkingCopyRow = z.infer<typeof selectWorkingCopySchema>;
export type CreateWorkingCopyInput = z.infer<typeof createWorkingCopyInputSchema>;
export type UpdateWorkingCopyInput = z.infer<typeof updateWorkingCopyInputSchema>;
