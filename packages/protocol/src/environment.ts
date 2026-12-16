import { z } from 'zod';

/** The body of `POST /api/environments`. */
export const newEnvironmentSchema = z.strictObject({ name: z.string().trim().min(1).max(50) });
export type NewEnvironment = z.infer<typeof newEnvironmentSchema>;

/** A place agents work in, with a folder of its own. */
export const environmentSchema = z.object({
  id: z.uuid(),
  ...newEnvironmentSchema.shape,
  /** Its folder in the workspace, made from the name it was created with. It never changes: an agent is kept by where it worked. */
  folder: z.string(),
  /** The one a thread is in unless told otherwise, which is always there. */
  isBuiltIn: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime()
});
export type Environment = z.infer<typeof environmentSchema>;

/** The environment a thread is in. */
export const threadEnvironmentSchema = environmentSchema.pick({ id: true, name: true });
export type ThreadEnvironment = z.infer<typeof threadEnvironmentSchema>;
