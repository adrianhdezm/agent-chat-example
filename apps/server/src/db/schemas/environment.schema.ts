import { sql } from 'drizzle-orm';
import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { createInsertSchema, createSelectSchema, createUpdateSchema } from 'drizzle-zod';
import { z } from 'zod';

import {
  type EnvironmentRepository,
  type EnvironmentVariable,
  type SetupStatus,
  environmentRepositorySchema,
  environmentVariableSchema,
  websitesSchema
} from '@cortex/protocol';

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
    repositories: text('repositories', { mode: 'json' }).$type<EnvironmentRepository[]>().notNull().default([]),
    setupScript: text('setup_script').notNull().default(''),
    allowedWebsites: text('allowed_websites', { mode: 'json' }).$type<string[]>().notNull().default([]),
    setupStatus: text('setup_status', { enum: ['ready', 'setting_up', 'failed'] as const satisfies readonly SetupStatus[] })
      .notNull()
      .default('ready'),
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
const repositories = environmentRepositorySchema.array();
const optionalLists = {
  variables: variables.optional(),
  repositories: repositories.optional(),
  allowedWebsites: websitesSchema.optional()
};

export const selectEnvironmentSchema = createSelectSchema(environment, { variables, repositories, allowedWebsites: websitesSchema });
export const createEnvironmentInputSchema = createInsertSchema(environment, optionalLists)
  .pick({
    name: true,
    folder: true,
    description: true,
    variables: true,
    repositories: true,
    setupScript: true,
    allowedWebsites: true,
    setupStatus: true
  })
  .strict();
export const updateEnvironmentInputSchema = createUpdateSchema(environment, optionalLists)
  .pick({
    name: true,
    description: true,
    variables: true,
    repositories: true,
    setupScript: true,
    allowedWebsites: true,
    setupStatus: true,
    setupError: true,
    archivedAt: true
  })
  .extend({ id: z.uuid() })
  .strict();

export type EnvironmentRow = z.infer<typeof selectEnvironmentSchema>;
export type CreateEnvironmentInput = z.infer<typeof createEnvironmentInputSchema>;
export type UpdateEnvironmentInput = z.infer<typeof updateEnvironmentInputSchema>;
