import type { Workspace } from '../../src/models/workspace.model.ts';

/** A workspace without a disk. `taken` are the folders there are. */
export function fakeWorkspace(taken = new Set<string>()): Workspace {
  return {
    create(folder) {
      const isFree = !taken.has(folder);
      taken.add(folder);
      return isFree;
    },
    remove(folder) {
      taken.delete(folder);
    },
    open: (folder) => (folder === null ? '/workspace' : `/workspace/${folder}/shared`)
  };
}
