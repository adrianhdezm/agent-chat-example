import { z } from 'zod';

/** How GitHub names a repository: `owner/name`. */
const GITHUB_NAME = /^[A-Za-z0-9][A-Za-z0-9-]*\/(?!\.{1,2}$)[\w.-]+$/;

/** Where a repository on GitHub can be named: its page, or an address that `git clone` takes. */
const GITHUB_ADDRESS = /^(?:https?:\/\/(?:[^@/]+@)?(?:www\.)?github\.com\/|ssh:\/\/git@github\.com\/|git@github\.com:)([^/]+\/[^/?#]+)/i;

/** The `owner/name` of a repository on GitHub, from that name or from any address of it; `null` for anything else. */
export function githubNameOf(text: string): string | null {
  const trimmed = text.trim();
  const name = (GITHUB_ADDRESS.exec(trimmed)?.[1] ?? trimmed).replace(/\.git$/, '');
  return GITHUB_NAME.test(name) ? name : null;
}

/** A folder on the machine the server runs on, as a person writes one: whole, or from the home folder with `~`. */
const folderSchema = z
  .string()
  .trim()
  .max(1000)
  .regex(/^(?:\/|~(?:\/|$))/, 'Give the whole path of the folder, such as ~/code/api');

/**
 * The body of `POST /api/projects/:id/repositories`: a repository that is in a folder already, or one on GitHub that is cloned into a
 * folder of its own in `parentFolder`, or in the server's own folder for them when that is left out.
 */
export const newRepositorySchema = z.discriminatedUnion('from', [
  z.strictObject({ from: z.literal('folder'), folder: folderSchema }),
  z.strictObject({ from: z.literal('github'), name: z.string().regex(GITHUB_NAME), parentFolder: folderSchema.optional() })
]);
export type NewRepository = z.infer<typeof newRepositorySchema>;

export const repositoryStatusSchema = z.enum(['cloning', 'ready', 'failed']);
export type RepositoryStatus = z.infer<typeof repositoryStatusSchema>;

/** A git repository a project is connected to: a folder on the machine the server runs on, which each new thread gets a worktree of. */
export const repositorySchema = z.object({
  id: z.uuid(),
  /** The name of its folder, which a thread's worktree has too. */
  name: z.string(),
  folder: z.string(),
  /** Its `owner/name` on GitHub; null when it is not from there. */
  githubName: z.string().nullable(),
  /** The branch new threads start from; null until it is cloned. */
  branch: z.string().nullable(),
  /** Whether the GitHub login of the server may push to it; null when that is not known. */
  canPush: z.boolean().nullable(),
  status: repositoryStatusSchema,
  /** Why it could not be cloned, when the status is `failed`. */
  error: z.string().nullable()
});
export type Repository = z.infer<typeof repositorySchema>;
