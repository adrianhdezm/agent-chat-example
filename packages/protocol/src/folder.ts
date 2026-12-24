import { z } from 'zod';

/** A folder on the machine the server runs on, as a person writes one: whole, or from the home folder with `~`. */
export const folderSchema = z
  .string()
  .trim()
  .max(1000)
  .regex(/^(?:\/|~(?:\/|$))/, 'Give the whole path of the folder, such as ~/code/api');

/** The query of `GET /api/folders`: the folder to look into, or the home folder. */
export const folderQuerySchema = z.strictObject({ folder: folderSchema.default('~') });

/** What is in a folder on the machine the server runs on, for the user to choose one: the folders in it that are not hidden, by name. */
export const folderListingSchema = z.object({
  folder: z.string(),
  /** The folder it is in; null for the topmost. */
  parent: z.string().nullable(),
  folders: z.array(
    z.object({
      name: z.string(),
      folder: z.string(),
      /** Whether git keeps a repository in it. */
      isRepository: z.boolean()
    })
  )
});
export type FolderListing = z.infer<typeof folderListingSchema>;
