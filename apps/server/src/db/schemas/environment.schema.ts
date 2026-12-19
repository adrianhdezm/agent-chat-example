import { sql } from 'drizzle-orm';
import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { createInsertSchema, createSelectSchema, createUpdateSchema } from 'drizzle-zod';
import { z } from 'zod';

import { type EnvironmentVariable, environmentVariableSchema, websitesSchema } from '@cortex/protocol';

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
    description: text('description').notNull().default(''),
    // Read and written as a whole, so not in a table of their own.
    variables: text('variables', { mode: 'json' }).$type<EnvironmentVariable[]>().notNull().default([]),
    allowedWebsites: text('allowed_websites', { mode: 'json' }).$type<string[]>().notNull().default([]),
    // Nothing reads or writes these four any longer: they go with the table.
    repositories: text('repositories', { mode: 'json' }).$type<unknown[]>().notNull().default([]),
    setupScript: text('setup_script').notNull().default(''),
    setupStatus: text('setup_status').notNull().default('ready'),
    setupError: text('setup_error').notNull().default(''),
    isBuiltIn: integer('is_built_in', { mode: 'boolean' }).notNull().default(false),
    archivedAt: integer('archived_at', { mode: 'timestamp_ms' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date())
  },
  (table) => [uniqueIndex('environments_name_idx').on(sql`lower(${table.name})`)]
);

const variables = environmentVariableSchema.array();
const optionalLists = {
  variables: variables.optional(),
  allowedWebsites: websitesSchema.optional()
};

export const selectEnvironmentSchema = createSelectSchema(environment, { variables, allowedWebsites: websitesSchema });
export const createEnvironmentInputSchema = createInsertSchema(environment, optionalLists)
  .pick({
    name: true,
    folder: true,
    description: true,
    variables: true,
    allowedWebsites: true
  })
  .strict();
export const updateEnvironmentInputSchema = createUpdateSchema(environment, optionalLists)
  .pick({
    name: true,
    description: true,
    variables: true,
    allowedWebsites: true,
    archivedAt: true
  })
  .extend({ id: z.uuid() })
  .strict();

export type EnvironmentRow = z.infer<typeof selectEnvironmentSchema>;
export type CreateEnvironmentInput = z.infer<typeof createEnvironmentInputSchema>;
export type UpdateEnvironmentInput = z.infer<typeof updateEnvironmentInputSchema>;
