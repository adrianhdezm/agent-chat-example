import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { createInsertSchema, createSelectSchema } from 'drizzle-zod';
import type { z } from 'zod';

import type { HarnessId } from '@cortex/protocol';

/** What was picked on the settings page for a harness. One without a row, or a column of it without a value, is as `.env` has it. */
export const harnessSettings = sqliteTable('harness_settings', {
  harness: text('harness', { enum: ['claude', 'codex'] as const satisfies readonly HarnessId[] }).primaryKey(),
  /** Not held to the models there are: one can be taken out of them later. */
  defaultModel: text('default_model'),
  /** Whether new threads are with it: at most one is. */
  isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false)
});

export const selectHarnessSettingsSchema = createSelectSchema(harnessSettings);
export const saveHarnessSettingsInputSchema = createInsertSchema(harnessSettings).strict();

/** The settings of a harness, as they are saved. */
export type HarnessSettingsModel = z.infer<typeof selectHarnessSettingsSchema>;
export type SaveHarnessSettingsInput = z.infer<typeof saveHarnessSettingsInputSchema>;
