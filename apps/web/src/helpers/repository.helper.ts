import { type NewRepository, type Repository, githubNameOf } from '@cortex/protocol';

/** What a project's repositories are for, said wherever they are listed. */
export const ABOUT_REPOSITORIES =
  'Each new thread gets a worktree of all of them, at the latest of the branch shown. Disconnecting one leaves its folder as it is.';

/** What the form that connects a repository holds. */
export interface RepositoryFieldValues {
  readonly from: NewRepository['from'];
  /** What names it on GitHub: `owner/name`, or an address of it. */
  readonly githubName: string;
  /** The folder it is cloned into one of its own in; blank for the server's own. */
  readonly parentFolder: string;
  /** The folder it is in already. */
  readonly folder: string;
  /** What sets each new worktree of it up; blank for nothing. */
  readonly setupCommand: string;
}

export const emptyRepositoryFields: RepositoryFieldValues = {
  from: 'github',
  githubName: '',
  parentFolder: '',
  folder: '',
  setupCommand: ''
};

/** Whether the server can find a folder by it, from wherever it runs. */
export function isWholePath(folder: string): boolean {
  return folder.startsWith('/') || folder === '~' || folder.startsWith('~/');
}

/** What the server is asked for, or what is wrong with the fields. */
export function toNewRepository({ from, githubName, parentFolder, folder, setupCommand }: RepositoryFieldValues): NewRepository | string {
  const [parent, own] = [parentFolder.trim(), folder.trim()];
  const setup = setupCommand.trim() === '' ? {} : { setupCommand: setupCommand.trim() };
  if (from === 'folder') {
    return isWholePath(own) ? { from, folder: own, ...setup } : 'Give the whole path of the folder, such as ~/code/api';
  }
  const name = githubNameOf(githubName);
  if (name === null) {
    return 'Give a repository on GitHub, such as owner/name';
  }
  if (parent === '') {
    return { from, name, ...setup };
  }
  return isWholePath(parent)
    ? { from, name, parentFolder: parent, ...setup }
    : 'Give the whole path of the folder to clone into, such as ~/code';
}

/** The names of the repositories in words, as "api and web". */
export function listNames(repositories: readonly Pick<Repository, 'name'>[]): string {
  return new Intl.ListFormat('en').format(repositories.map(({ name }) => name));
}

/**
 * The address that has VS Code open a folder, on the computer the browser runs on. In a window of its own, or the one that has the
 * folder already: without `windowId` it would take the place of what is open in another.
 */
export function vsCodeUrlOf(folder: string): string {
  const path = folder.split('/').map(encodeURIComponent).join('/');
  return `vscode://file${path}/?windowId=_blank`;
}
