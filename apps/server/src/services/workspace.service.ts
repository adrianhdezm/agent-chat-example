import { existsSync, mkdirSync, realpathSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';

import type { Workspace } from '../models/workspace.model.ts';

/** What a thread's folder is called: an id, and nothing that leads elsewhere. */
const THREAD_ID = /^[0-9a-f-]{36}$/;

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
    if (!THREAD_ID.test(threadId) || realpathSync(folder) !== path.join(realpathSync(this.#root), threadId)) {
      throw new Error(`${folder} is no thread's folder`);
    }
    // An agent that has just been stopped can still write a last file.
    await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
