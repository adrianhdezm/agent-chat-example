import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { createInsertSchema, createSelectSchema } from 'drizzle-zod';
import type { z } from 'zod';

import { type SkillFile, skillFileSchema } from '@cortex/protocol';

import { skill } from './skill.schema.ts';

export const skillVersion = sqliteTable(
  'skill_versions',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    skillId: text('skill_id')
      .notNull()
      .references(() => skill.id, { onDelete: 'cascade' }),
    // Its place among the skill's versions, as the skill's `version` gave it: 1 for the first.
    version: integer('version').notNull(),
    description: text('description').notNull(),
    instructions: text('instructions').notNull(),
    files: text('files', { mode: 'json' }).$type<SkillFile[]>().notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date())
  },
  (table) => [uniqueIndex('skill_versions_skill_id_version_idx').on(table.skillId, table.version)]
);

export const selectSkillVersionSchema = createSelectSchema(skillVersion, { files: skillFileSchema.array() });
export const createSkillVersionInputSchema = createInsertSchema(skillVersion, { files: skillFileSchema.array() })
  .pick({ skillId: true, description: true, instructions: true, files: true })
  .strict();

/** A version of a skill, as it is saved. */
export type SkillVersionModel = z.infer<typeof selectSkillVersionSchema>;
export type CreateSkillVersionInput = z.infer<typeof createSkillVersionInputSchema>;
