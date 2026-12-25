import type { Workspace } from '../../src/thread/workspace.service.ts';

/** A workspace without a disk. `removed` are the folders it was told to remove. The skills of a thread are where it says, unwritten. */
export function fakeWorkspace(removed: string[] = []): Workspace {
  const folderOf = (threadId: string): string => `/workspace/${threadId}`;
  return {
    open: folderOf,
    putSkills: (threadId, skills) => (skills.length === 0 ? undefined : `/workspace/.skills/${threadId}/cortex`),
    filesFolder: (threadId) => `/workspace/.files/${threadId}`,
    threadsWithFiles: () => [],
    remove(threadId) {
      removed.push(folderOf(threadId));
      return Promise.resolve();
    }
  };
}
