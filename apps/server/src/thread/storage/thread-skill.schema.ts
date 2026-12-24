import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { createInsertSchema, createSelectSchema } from 'drizzle-zod';
import type { z } from 'zod';

import { type SkillFile, type SkillInvoker, skillFileSchema } from '@cortex/protocol';

import { thread } from './thread.schema.ts';

export const threadSkill = sqliteTable(
  'thread_skills',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    threadId: text('thread_id')
      .notNull()
      .references(() => thread.id, { onDelete: 'cascade' }),
    // The skill it was copied from, and at which version: the skill can change or go, and the thread goes on with this copy.
    skillId: text('skill_id').notNull(),
    version: integer('version').notNull(),
    name: text('name').notNull(),
    invocableBy: text('invocable_by', { enum: ['anyone', 'user', 'agent'] as const satisfies readonly SkillInvoker[] })
      .notNull()
      .default('anyone'),
    description: text('description').notNull(),
    instructions: text('instructions').notNull(),
    files: text('files', { mode: 'json' }).$type<SkillFile[]>().notNull()
  },
  (table) => [uniqueIndex('thread_skills_thread_id_name_idx').on(table.threadId, table.name)]
);

export const selectThreadSkillSchema = createSelectSchema(threadSkill, { files: skillFileSchema.array() });
export const createThreadSkillInputSchema = createInsertSchema(threadSkill, { files: skillFileSchema.array() })
  .pick({ skillId: true, version: true, name: true, invocableBy: true, description: true, instructions: true, files: true })
  .strict();

/** A skill of a thread, as it is saved: what the skill said when the thread took it. */
export type ThreadSkillModel = z.infer<typeof selectThreadSkillSchema>;
/** What is told of a thread's skill, to its agent and to the clients: all but what it says. */
export type ThreadSkillSummary = Pick<ThreadSkillModel, 'skillId' | 'version' | 'name' | 'description' | 'invocableBy'>;
/** A skill for a thread to keep, without the thread. */
export type CreateThreadSkillInput = z.infer<typeof createThreadSkillInputSchema>;

/** The skills a thread has from now on, in place of those it had. */
export interface ReplaceThreadSkillsInput {
  readonly threadId: string;
  readonly skills: readonly CreateThreadSkillInput[];
}
