import type { Workspace } from '../../src/models/workspace.model.ts';

/** A workspace without a disk. `taken` are the folders there are, and `removed` the copies it was told to remove. */
export function fakeWorkspace(taken = new Set<string>(), removed: string[] = []): Workspace {
  const copyPath = (folder: string, id: string): string => `/workspace/${folder}/copies/${id}`;
  const notesPath = (folder: string | null, threadId: string): string => `/workspace/${folder ?? ''}/notes/${threadId}`;
  return {
    create(folder) {
      const isFree = !taken.has(folder);
      taken.add(folder);
      return isFree;
    },
    remove(folder) {
      taken.delete(folder);
    },
    open: (folder) => (folder === null ? '/workspace' : `/workspace/${folder}/shared`),
    basePath: (folder, repository) => `/git/${folder}/${repository}`,
    copyPath,
    removeCopy(folder, id) {
      removed.push(copyPath(folder, id));
      return Promise.resolve();
    },
    openNotes: notesPath,
    removeNotes(folder, threadId) {
      removed.push(notesPath(folder, threadId));
      return Promise.resolve();
    }
  };
}
