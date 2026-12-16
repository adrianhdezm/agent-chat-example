import { mkdirSync, rmdirSync } from 'node:fs';
import path from 'node:path';

import type { Workspace } from '../models/workspace.model.ts';

/**
 * Where the agents of an environment work together. One folder down, as an agent can change all that is in the folder it works in,
 * and an environment will keep more than that.
 */
const SHARED = 'shared';

/** The environments' folders on this machine, in `root`. */
export function createWorkspace(root: string): Workspace {
  return {
    create(folder) {
      mkdirSync(root, { recursive: true });
      try {
        mkdirSync(path.join(root, folder));
        return true;
      } catch (err) {
        if (err instanceof Error && 'code' in err && err.code === 'EEXIST') {
          return false;
        }
        throw err;
      }
    },
    remove(folder) {
      rmdirSync(path.join(root, folder));
    },
    open(folder) {
      const opened = folder === null ? root : path.join(root, folder, SHARED);
      mkdirSync(opened, { recursive: true });
      return opened;
    }
  };
}
