import { existsSync, mkdirSync, realpathSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';

import { THREAD_ID_PATTERN } from './thread.constants.ts';

/** The folder all threads work in, each in one of its own, named for its id. */
export interface Workspace {
  /** The folder of a thread, made when it is not there yet. It never changes: an agent is kept by where it worked. */
  open(threadId: string): string;
  /** Removes the folder of a thread with all that is in it, if it is there. */
  remove(threadId: string): Promise<void>;
}

/** The threads' folders on this machine, in `root`. */
export class WorkspaceService implements Workspace {
  readonly #root: string;

  constructor(root: string) {
    this.#root = root;
  }

  open(threadId: string): string {
    const folder = path.join(this.#root, threadId);
    mkdirSync(folder, { recursive: true });
    return folder;
  }

  async remove(threadId: string): Promise<void> {
    const folder = path.join(this.#root, threadId);
    if (!existsSync(folder)) {
      return;
    }
    // An agent works in there: a folder it swapped for a link must not lead the removal out.
    if (!THREAD_ID_PATTERN.test(threadId) || realpathSync(folder) !== path.join(realpathSync(this.#root), threadId)) {
      throw new Error(`${folder} is no thread's folder`);
    }
    // An agent that has just been stopped can still write a last file.
    await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
