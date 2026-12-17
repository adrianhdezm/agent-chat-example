import { z } from 'zod';

import { isHostname } from './website.ts';

export const GITHUB_HOST = 'github.com';

const OWNER_AND_NAME = /^[a-z0-9](?:[a-z0-9-]{0,38})\/(?!\.{1,2}$)[\w.-]{1,100}$/i;
/** An address with a host, over HTTPS or SSH, or as `gh` writes it. */
const ADDRESS = /^(?:(?:https:\/\/)?([^/:@]+)\/|git@([^/:@]+):)([^/]+\/[^/]+)$/i;

/** The parts of a repository's full name: its host, and its owner and name there. */
export function splitRepositoryName(fullName: string): { readonly host: string; readonly path: string } {
  const [name, owner, host] = fullName.split('/').toReversed();
  return { host: host ?? GITHUB_HOST, path: `${owner ?? ''}/${name ?? ''}` };
}

/** The full name of a repository, from its parts. */
export function joinRepositoryName(host: string, path: string): string {
  return host === GITHUB_HOST ? path : `${host}/${path}`;
}

function toFullName(address: string): string {
  const bare = address.replace(/\/$/, '').replace(/\.git$/i, '');
  const [, webHost, sshHost, path] = ADDRESS.exec(bare) ?? [];
  const host = (webHost ?? sshHost)?.toLowerCase();
  return host === undefined || path === undefined ? bare : joinRepositoryName(host, path);
}

function isFullName(fullName: string): boolean {
  const { host, path } = splitRepositoryName(fullName);
  return isHostname(host) && OWNER_AND_NAME.test(path) && fullName === joinRepositoryName(host, path);
}

/**
 * A repository, as `gh` writes it: `owner/name` on github.com, and `host/owner/name` on a GitHub Enterprise server. Read from its
 * address too. Nothing else is taken, such as an address with a login in it: what is left is safe to hand to `git`. Whether the host is
 * a GitHub one that can be trusted is up to `gh`, which has to have a login for it.
 */
export const repositoryNameSchema = z
  .string()
  .trim()
  .transform(toFullName)
  .refine(isFullName, 'Write a repository as owner/name, or paste its address on GitHub.');

/** The query of `GET /api/github/status`, and of the one for a repository: which GitHub. */
export const gitHubHostSchema = z.string().toLowerCase().refine(isHostname).default(GITHUB_HOST);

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
