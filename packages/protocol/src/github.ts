import { z } from 'zod';

const FULL_NAME = /^[a-z0-9](?:[a-z0-9-]{0,38})\/(?!\.{1,2}$)[\w.-]{1,100}$/i;
const ADDRESS = /^(?:https:\/\/github\.com\/|git@github\.com:)/i;

/**
 * A repository on GitHub, as `owner/name`. Read from its address too. Nothing else is taken, such as another host or an address with a
 * login in it: what is left is safe to hand to `git`.
 */
export const repositoryNameSchema = z
  .string()
  .trim()
  .transform((address) =>
    address
      .replace(ADDRESS, '')
      .replace(/\/$/, '')
      .replace(/\.git$/i, '')
  )
  .refine((name) => FULL_NAME.test(name), 'Write a repository as owner/name, or paste its address on github.com.');

/** The answer of `GET /api/github/status`: whether `gh` is there and logged in, and as whom. */
export const gitHubStatusSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('ready'), account: z.string() }),
  z.object({ status: z.literal('not_installed') }),
  z.object({ status: z.literal('logged_out') }),
  z.object({ status: z.literal('unreachable') })
]);
export type GitHubStatus = z.infer<typeof gitHubStatusSchema>;

/** The answer of `GET /api/github/repositories/:owner/:name`. */
export const gitHubRepositorySchema = z.object({
  fullName: z.string(),
  mainBranch: z.string(),
  /** Whether the account of `gh` can push to it. */
  canPush: z.boolean()
});
export type GitHubRepository = z.infer<typeof gitHubRepositorySchema>;

/** The answer of `GET /api/environments/:id/branches`: those besides the main ones. */
export const branchesSchema = z.array(z.string());

/** A branch to start on, as git takes them, less what could be read as an option. */
export const branchNameSchema = z
  .string()
  .max(200)
  .regex(/^(?![-/.])(?!.*(?:\.\.|\/\/|@\{))[^\s~^:?*[\\\p{Cc}]+(?<![/.])$/u);
