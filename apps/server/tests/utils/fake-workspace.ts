import type { Workspace } from '../../src/thread/workspace.service.ts';

/** A workspace without a disk. `removed` are the folders it was told to remove. */
export function fakeWorkspace(removed: string[] = []): Workspace {
  const folderOf = (threadId: string): string => `/workspace/${threadId}`;
  return {
    open: folderOf,
    remove(threadId) {
      removed.push(folderOf(threadId));
      return Promise.resolve();
    }
  };
}
