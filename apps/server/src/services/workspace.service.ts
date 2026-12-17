import { existsSync, mkdirSync, realpathSync, rmdirSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';

import type { Workspace } from '../models/workspace.model.ts';

/**
 * Where the agents of an environment work together. One folder down, as an agent can change all that is in the folder it works in,
 * and an environment will keep more than that.
 */
const SHARED = 'shared';
const COPIES = 'copies';
const NOTES = 'notes';

/** What a folder made for one working copy or one thread is called: an id, and nothing that leads elsewhere. */
const ID = /^[0-9a-f-]{36}$/;

/** Removes the folder `id` in `parent`, if it is there. */
async function removeFrom(parent: string, id: string): Promise<void> {
  const folder = path.join(parent, id);
  if (!existsSync(folder)) {
    return;
  }
  // An agent works in there: a folder it swapped for a link must not lead the removal out.
  if (!ID.test(id) || realpathSync(folder) !== path.join(realpathSync(parent), id)) {
    throw new Error(`${folder} is not one an agent was given`);
  }
  // An agent that has just been stopped can still write a last file.
  await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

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
    open(folder) {
      const opened = folder === null ? root : path.join(root, folder, SHARED);
      mkdirSync(opened, { recursive: true });
      return opened;
    },
    basePath: (folder, repository) => path.join(bases, folder, repository),
    copyPath: (folder, id) => path.join(root, folder, COPIES, id),
    removeCopy: (folder, id) => removeFrom(path.join(root, folder, COPIES), id),
    openNotes(folder, threadId) {
      const opened = path.join(root, folder ?? '', NOTES, threadId);
      mkdirSync(opened, { recursive: true });
      return opened;
    },
    removeNotes: (folder, threadId) => removeFrom(path.join(root, folder ?? '', NOTES), threadId)
  };
}
