import { sql } from 'drizzle-orm';
import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { createInsertSchema, createSelectSchema, createUpdateSchema } from 'drizzle-zod';
import { z } from 'zod';

/** The environment of a thread that names none. The migration that made the table added it. */
export const DEFAULT_ENVIRONMENT_ID = 'defa0000-0000-4000-8000-000000000001';

export const environment = sqliteTable(
  'environments',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    name: text('name').notNull(),
    folder: text('folder').notNull().unique(),
    isBuiltIn: integer('is_built_in', { mode: 'boolean' }).notNull().default(false),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date())
  },
  (table) => [uniqueIndex('environments_name_idx').on(sql`lower(${table.name})`)]
);

export const selectEnvironmentSchema = createSelectSchema(environment);
export const createEnvironmentInputSchema = createInsertSchema(environment).pick({ name: true, folder: true }).strict();
export const updateEnvironmentInputSchema = createUpdateSchema(environment).pick({ name: true }).extend({ id: z.uuid() }).strict();

export type EnvironmentRow = z.infer<typeof selectEnvironmentSchema>;
export type CreateEnvironmentInput = z.infer<typeof createEnvironmentInputSchema>;
export type UpdateEnvironmentInput = z.infer<typeof updateEnvironmentInputSchema>;
