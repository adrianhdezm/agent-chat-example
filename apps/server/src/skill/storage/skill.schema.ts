import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { createInsertSchema, createSelectSchema, createUpdateSchema } from 'drizzle-zod';
import { z } from 'zod';

import type { SkillInvoker } from '@cortex/protocol';

import type { CreateSkillVersionInput } from './skill-version.schema.ts';

export const skill = sqliteTable(
  'skills',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    // Lowercase by its rules, so no two differ only in case.
    name: text('name').notNull(),
    // The number of its latest version, which the next one is counted from.
    version: integer('version').notNull(),
    // Who can start it. As its name, it is the skill's and no version's.
    invocableBy: text('invocable_by', { enum: ['anyone', 'user', 'agent'] as const satisfies readonly SkillInvoker[] })
      .notNull()
      .default('anyone'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date())
  },
  (table) => [uniqueIndex('skills_name_idx').on(table.name)]
);

export const selectSkillSchema = createSelectSchema(skill);
export const createSkillInputSchema = createInsertSchema(skill).pick({ name: true, invocableBy: true }).strict();
export const updateSkillInputSchema = createUpdateSchema(skill).pick({ name: true, invocableBy: true }).extend({ id: z.uuid() }).strict();

/** A skill, as it is saved: what it says is in its versions. */
export type SkillModel = z.infer<typeof selectSkillSchema>;
/** A skill is made with what its first version says. */
export type CreateSkillInput = z.infer<typeof createSkillInputSchema> & Omit<CreateSkillVersionInput, 'skillId'>;
export type UpdateSkillInput = z.infer<typeof updateSkillInputSchema>;
