import { sql } from 'drizzle-orm';
import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { createInsertSchema, createSelectSchema, createUpdateSchema } from 'drizzle-zod';
import { z } from 'zod';

import type { RepositoryStatus } from '@cortex/protocol';

import { project } from './project.schema.ts';

export const repository = sqliteTable(
  'repositories',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    projectId: text('project_id')
      .notNull()
      .references(() => project.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    folder: text('folder').notNull(),
    githubName: text('github_name'),
    branch: text('branch'),
    canPush: integer('can_push', { mode: 'boolean' }),
    status: text('status', { enum: ['cloning', 'ready', 'failed'] as const satisfies readonly RepositoryStatus[] }).notNull(),
    error: text('error'),
    setupCommand: text('setup_command')
  },
  // Each is a folder of that name in a thread's own, and some disks take two cases of a name for one.
  (table) => [uniqueIndex('repositories_project_id_name_idx').on(table.projectId, sql`lower(${table.name})`)]
);

export const selectRepositorySchema = createSelectSchema(repository);
export const createRepositoryInputSchema = createInsertSchema(repository).omit({ id: true }).strict();
export const updateRepositoryInputSchema = createUpdateSchema(repository)
  .pick({ branch: true, status: true, error: true, setupCommand: true })
  .extend({ id: z.uuid() })
  .strict();

/** A repository of a project, as it is saved. */
export type RepositoryModel = z.infer<typeof selectRepositorySchema>;
export type CreateRepositoryInput = z.infer<typeof createRepositoryInputSchema>;
export type UpdateRepositoryInput = z.infer<typeof updateRepositoryInputSchema>;
