import { z } from 'zod';

export const MAX_ACCESS_TOKEN_NAME_LENGTH = 64;

/** The name of a token: lowercase letters, digits and single hyphens, none of them at either end. */
export const accessTokenNameSchema = z
  .string()
  .trim()
  .max(MAX_ACCESS_TOKEN_NAME_LENGTH)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

/** The token as a header can carry it: visible ASCII with no space, so without a word before it, as `Bearer`. */
export const accessTokenValueSchema = z
  .string()
  .trim()
  .max(8192)
  .regex(/^[\x21-\x7e]+$/);

/** The body of `POST /api/access-tokens`. The value is sent this way only: nothing the server answers has it. */
export const newAccessTokenSchema = z.strictObject({ name: accessTokenNameSchema, value: accessTokenValueSchema });
export type NewAccessToken = z.infer<typeof newAccessTokenSchema>;

/** The body of `PATCH /api/access-tokens/:id`: what changes. */
export const accessTokenChangesSchema = newAccessTokenSchema.partial();
export type AccessTokenChanges = z.infer<typeof accessTokenChangesSchema>;

/** A secret that lets one in somewhere, as the headers of an MCP server can include it: by its name, and never with its value. */
export const accessTokenSchema = z.object({
  id: z.uuid(),
  name: accessTokenNameSchema,
  /** Whether its value can still be read, which it cannot once the key it was encrypted with is lost. */
  isReadable: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime()
});
export type AccessToken = z.infer<typeof accessTokenSchema>;
