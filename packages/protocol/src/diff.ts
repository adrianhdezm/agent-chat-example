import { z } from 'zod';

import { pullRequestSchema } from './pull-request.ts';

export const fileChangeSchema = z.enum(['added', 'modified', 'renamed', 'deleted']);
export type FileChange = z.infer<typeof fileChangeSchema>;

/** A file that a thread changed in a repository, from how it was when the thread got its worktree. */
export const changedFileSchema = z.object({
  /** Where it is in the repository by now, or was, when it is deleted. */
  path: z.string(),
  /** Where it was, when it is renamed; null otherwise. */
  previousPath: z.string().nullable(),
  change: fileChangeSchema,
  /** The lines that were added and taken out. None are counted of a file that is shown by its size. */
  additions: z.int().nonnegative(),
  deletions: z.int().nonnegative(),
  /**
   * The hunks of its diff, as git writes them, each from its `@@` line on. Null when there are none, as for an empty file, when it is
   * shown by its size, and when it is too long to be sent, which the counts tell.
   */
  hunks: z.string().nullable(),
  /** The bytes it had and has, null where there is no file, when it is not text or a very big one; null for all others. */
  size: z.object({ before: z.int().nonnegative().nullable(), after: z.int().nonnegative().nullable() }).nullable()
});
export type ChangedFile = z.infer<typeof changedFileSchema>;

/** A commit of a thread's in a repository. */
export const commitSchema = z.object({
  /** Its whole id, as git has it. */
  id: z.string(),
  /** The first line of its message. */
  subject: z.string()
});
export type Commit = z.infer<typeof commitSchema>;

/** What a thread changed in one of its repositories. `GET /api/threads/:id/diff` gives one for each it has, by name. */
export const repositoryDiffSchema = z.object({
  /** The name of the repository, which its folder in the thread's has too. */
  name: z.string(),
  /** By path. Only the first when there are very many, while the counts are of all. */
  files: changedFileSchema.array(),
  fileCount: z.int().nonnegative(),
  additions: z.int().nonnegative(),
  deletions: z.int().nonnegative(),
  /** What was committed since the thread got its worktree, the latest first. Only the latest when there are very many. */
  commits: commitSchema.array(),
  /** How many files have something that is in no commit yet. */
  uncommittedCount: z.int().nonnegative(),
  /** The pull request there could be of the commits, or that is open; null when nothing is committed, or it is not from GitHub. */
  pullRequest: pullRequestSchema.nullable(),
  /** Why it could not be read; null when it was. */
  error: z.string().nullable()
});
export type RepositoryDiff = z.infer<typeof repositoryDiffSchema>;
