import type { GitHubRepository, GitHubStatus } from '@cortex/protocol';

/** GitHub, as the account `gh` is logged in with sees it. */
export interface GitHub {
  status(): Promise<GitHubStatus>;
  /** The repository, or undefined when there is none or the account may not see it: GitHub does not say which. */
  repository(fullName: string): Promise<GitHubRepository | undefined>;
  branches(fullName: string): Promise<string[]>;
}
