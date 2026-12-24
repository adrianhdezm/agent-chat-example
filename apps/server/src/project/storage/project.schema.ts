import { sql } from 'drizzle-orm';
import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { createInsertSchema, createSelectSchema, createUpdateSchema } from 'drizzle-zod';
import { z } from 'zod';

export const project = sqliteTable(
  'projects',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    name: text('name').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date())
  },
  (table) => [uniqueIndex('projects_name_idx').on(sql`lower(${table.name})`)]
);

export const selectProjectSchema = createSelectSchema(project);
export const createProjectInputSchema = createInsertSchema(project).pick({ name: true }).strict();
export const updateProjectInputSchema = createUpdateSchema(project).pick({ name: true }).extend({ id: z.uuid() }).strict();

/** A project, as it is saved. */
export type ProjectModel = z.infer<typeof selectProjectSchema>;
export type CreateProjectInput = z.infer<typeof createProjectInputSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectInputSchema>;
