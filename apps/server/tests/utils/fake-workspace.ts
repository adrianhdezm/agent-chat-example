import type { Workspace } from '../../src/models/workspace.model.ts';

/** A workspace without a disk. `taken` are the folders there are, `removed` the copies it was told to remove, and `others` how many files are in each. */
export function fakeWorkspace(taken = new Set<string>(), removed: string[] = [], others = { count: 0 }): Workspace {
  const copyPath = (folder: string, id: string): string => `/workspace/${folder}/copies/${id}`;
  return {
    create(folder) {
      const isFree = !taken.has(folder);
      taken.add(folder);
      return isFree;
    },
    remove(folder) {
      taken.delete(folder);
    },
    openShared: (folder) => (folder === null ? '/workspace' : `/workspace/${folder}/shared`),
    basePath: (folder, repository) => `/git/${folder}/${repository}`,
    copyPath,
    openEmptyCopy: copyPath,
    countOthers: () => Promise.resolve(others.count),
    removeCopy(folder, id) {
      removed.push(copyPath(folder, id));
      return Promise.resolve();
    }
  };
}
