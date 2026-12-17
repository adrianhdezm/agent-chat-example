import { existsSync, mkdirSync, realpathSync, rmdirSync } from 'node:fs';
import { readdir, rm } from 'node:fs/promises';
import path from 'node:path';

import type { Workspace } from '../models/workspace.model.ts';

/** Where the threads of an environment worked together, before each had a folder of its own. */
const SHARED = 'shared';
const COPIES = 'copies';

/** What Claude's sandbox makes in the folder it starts in. */
const LEFT_BY_AGENTS = ['.claude'];

/** What a working copy's folder is called: an id, and nothing that leads elsewhere. */
const COPY_ID = /^[0-9a-f-]{36}$/;

/**
 * The environments' folders on this machine, in `root`. Their base clones are in `bases`, which no agent can write in: the server runs
 * git there, in no sandbox, and threads from before there were environments work in `root` itself.
 */
export function createWorkspace(root: string, bases: string): Workspace {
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
    openShared(folder) {
      const opened = folder === null ? root : path.join(root, folder, SHARED);
      mkdirSync(opened, { recursive: true });
      return opened;
    },
    basePath: (folder, repository) => path.join(bases, folder, repository),
    copyPath: (folder, id) => path.join(root, folder, COPIES, id),
    openEmptyCopy(folder, id) {
      const copy = path.join(root, folder, COPIES, id);
      mkdirSync(copy, { recursive: true });
      return copy;
    },
    async countOthers(folder, id, known) {
      const copy = path.join(root, folder, COPIES, id);
      const names = existsSync(copy) ? await readdir(copy) : [];
      return names.filter((name) => !known.includes(name) && !LEFT_BY_AGENTS.includes(name)).length;
    },
    async removeCopy(folder, id) {
      const copies = path.join(root, folder, COPIES);
      const copy = path.join(copies, id);
      if (!existsSync(copy)) {
        return;
      }
      // An agent works in there: a folder it swapped for a link must not lead the removal out.
      if (!COPY_ID.test(id) || realpathSync(copy) !== path.join(realpathSync(copies), id)) {
        throw new Error(`${copy} is no working copy`);
      }
      // An agent that has just been stopped can still write a last file.
      await rm(copy, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  };
}
