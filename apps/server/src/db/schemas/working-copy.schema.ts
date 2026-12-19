import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { createInsertSchema, createSelectSchema } from 'drizzle-zod';
import type { z } from 'zod';

import { environment } from './environment.schema.ts';

/** The folder a thread works in, in that of its environment. Its id names it. */
export const workingCopy = sqliteTable('working_copies', {
  id: text('id').primaryKey(),
  environmentId: text('environment_id')
    .notNull()
    .references(() => environment.id),
  // Nothing reads these two any longer: they go with the table.
  repositories: text('repositories', { mode: 'json' })
    .$type<unknown[]>()
    .notNull()
    .$defaultFn(() => []),
  branch: text('branch'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date())
});

export const selectWorkingCopySchema = createSelectSchema(workingCopy);
export const createWorkingCopyInputSchema = createInsertSchema(workingCopy).pick({ id: true, environmentId: true }).strict();

export type WorkingCopyRow = z.infer<typeof selectWorkingCopySchema>;
export type CreateWorkingCopyInput = z.infer<typeof createWorkingCopyInputSchema>;
