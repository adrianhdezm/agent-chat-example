import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { createInsertSchema, createSelectSchema, createUpdateSchema } from 'drizzle-zod';
import { z } from 'zod';

export const accessToken = sqliteTable(
  'access_tokens',
  {
    id: text('id').primaryKey(),
    // Lowercase by its rules, so no two differ only in case.
    name: text('name').notNull(),
    // The value as `SecretBox` gives it: that as it is never comes here.
    sealedValue: text('sealed_value').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date())
  },
  (table) => [uniqueIndex('access_tokens_name_idx').on(table.name)]
);

export const selectAccessTokenSchema = createSelectSchema(accessToken);
// Its id comes with it: the value is encrypted for that id before anything is saved.
export const createAccessTokenInputSchema = createInsertSchema(accessToken, { id: z.uuid() })
  .pick({ id: true, name: true, sealedValue: true })
  .strict();
export const updateAccessTokenInputSchema = createUpdateSchema(accessToken)
  .pick({ name: true, sealedValue: true })
  .extend({ id: z.uuid() })
  .strict();

/** A token, as it is saved: encrypted. */
export type AccessTokenModel = z.infer<typeof selectAccessTokenSchema>;
export type CreateAccessTokenInput = z.infer<typeof createAccessTokenInputSchema>;
export type UpdateAccessTokenInput = z.infer<typeof updateAccessTokenInputSchema>;
