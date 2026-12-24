import { z } from 'zod';

import { repositorySchema } from './repository.ts';

/** The most characters a project's name may have, once trimmed. */
export const MAX_PROJECT_NAME_LENGTH = 50;

/** The body of `POST /api/projects`. */
export const newProjectSchema = z.strictObject({ name: z.string().trim().min(1).max(MAX_PROJECT_NAME_LENGTH) });
export type NewProject = z.infer<typeof newProjectSchema>;

/** The body of `PATCH /api/projects/:id`: the name it is renamed to. */
export const projectChangesSchema = newProjectSchema;

/** A group of threads that belong together. Which ones is said by each thread, with its `projectId`. */
export const projectSchema = z.object({
  id: z.uuid(),
  ...newProjectSchema.shape,
  /** The repositories it is connected to, by name. */
  repositories: z.array(repositorySchema),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime()
});
export type Project = z.infer<typeof projectSchema>;
