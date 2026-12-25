import { type NewRepository, githubNameOf } from '@cortex/protocol';

import { t } from '~/i18n/i18n';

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
    return isWholePath(own) ? { from, folder: own, ...setup } : t('repositories.folderError');
  }
  const name = githubNameOf(githubName);
  if (name === null) {
    return t('repositories.nameError');
  }
  if (parent === '') {
    return { from, name, ...setup };
  }
  return isWholePath(parent) ? { from, name, parentFolder: parent, ...setup } : t('repositories.parentError');
}

/**
 * The address that has VS Code open a folder, on the computer the browser runs on. In a window of its own, or the one that has the
 * folder already: without `windowId` it would take the place of what is open in another.
 */
export function vsCodeUrlOf(folder: string): string {
  const path = folder.split('/').map(encodeURIComponent).join('/');
  return `vscode://file${path}/?windowId=_blank`;
}
