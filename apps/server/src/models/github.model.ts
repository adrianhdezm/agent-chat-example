import type { GitHubRepository, GitHubStatus } from '@cortex/protocol';

/** GitHub, or a GitHub Enterprise server, as the account `gh` is logged in with there sees it. Nothing is sent to a host it has no login for. */
export interface GitHub {
  status(host: string): Promise<GitHubStatus>;
  /** The repository, or undefined when there is none or the account may not see it: GitHub does not say which. */
  repository(fullName: string): Promise<GitHubRepository | undefined>;
  branches(fullName: string): Promise<string[]>;
}
