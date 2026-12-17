import { type GitHubRepository, type GitHubStatus, repositoryNameSchema } from '@cortex/protocol';

/** The adding of a repository to an environment, which is looked up first. */
export interface RepositoryCheckState {
  readonly address: string;
  readonly isChecking: boolean;
  readonly error: string | null;
  /** What is good to know of one that was just added. */
  readonly note: string | null;
}

export type RepositoryCheckAction =
  | { readonly type: 'edited'; readonly address: string }
  | { readonly type: 'checking' }
  | { readonly type: 'found'; readonly repository: GitHubRepository }
  | { readonly type: 'refused'; readonly error: string };

export const emptyCheck: RepositoryCheckState = { address: '', isChecking: false, error: null, note: null };

export function repositoryCheckReducer(state: RepositoryCheckState, action: RepositoryCheckAction): RepositoryCheckState {
  switch (action.type) {
    case 'edited':
      return { ...state, address: action.address, error: null, note: null };
    case 'checking':
      return { ...state, isChecking: true, error: null, note: null };
    case 'found': {
      const { fullName, canPush } = action.repository;
      return {
        ...emptyCheck,
        note: canPush ? null : `You can read ${fullName}, and not push to it: agents cannot open pull requests from it.`
      };
    }
    case 'refused':
      return { ...state, isChecking: false, error: action.error };
  }
}

const PROBLEM: Record<Exclude<GitHubStatus['status'], 'ready'>, string> = {
  not_installed: 'Repositories need gh, which is not installed. Get it at cli.github.com.',
  logged_out: 'gh has no login for GitHub. Run "gh auth login" in a terminal.',
  unreachable: 'GitHub does not answer. Try again later.'
};

/** Why no repository can be added now; undefined when one can. */
export function problemOf(status: GitHubStatus): string | undefined {
  return status.status === 'ready' ? undefined : PROBLEM[status.status];
}

/** The full name an address stands for, or why it cannot be added to those there are. */
export function readAddress(address: string, names: readonly string[]): { readonly fullName: string } | { readonly error: string } {
  const read = repositoryNameSchema.safeParse(address);
  if (!read.success) {
    return { error: read.error.issues[0]?.message ?? 'This is no repository.' };
  }
  return names.some((name) => name.toLowerCase() === read.data.toLowerCase())
    ? { error: `${read.data} is there already.` }
    : { fullName: read.data };
}
