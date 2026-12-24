import { type Dirent, existsSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

import type { FolderListing } from '@cortex/protocol';

import { ConflictError } from '../platform/errors/conflict.error.ts';
import { resolveFolder } from '../platform/lib/folder.ts';
import { logger } from '../platform/logger.ts';
import { ASKED_FOR_FOLDERS } from './project.constants.ts';

/** The folders of the machine the server runs on, for the user to choose one: a browser does not say where a folder is that is chosen in it. */
export class FolderService {
  /** What is in a folder. Throws `ConflictError`, which says why, when that cannot be read. */
  list(wanted: string): FolderListing {
    const folder = resolveFolder('/', wanted);
    const parent = path.dirname(folder);
    const folders = this.#read(folder)
      .filter((entry) => !entry.name.startsWith('.') && this.#isFolder(folder, entry))
      .map(({ name }) => ({ name, folder: path.join(folder, name), isRepository: this.#isRepository(path.join(folder, name)) }))
      .sort((one, other) => one.name.localeCompare(other.name, 'en', { numeric: true }));
    return { folder, parent: parent === folder ? null : parent, folders };
  }

  #read(folder: string): Dirent[] {
    try {
      return readdirSync(folder, { withFileTypes: true });
    } catch (err) {
      logger.info({ err, folder }, 'folder not read');
      const isThere = existsSync(folder);
      throw new ConflictError(
        isThere ? `Cortex cannot look into ${folder}.` : `There is no folder ${folder} on the computer Cortex runs on.`
      );
    }
  }

  /** A link to a folder counts as one. */
  #isFolder(parent: string, entry: Dirent): boolean {
    const isLink = entry.isSymbolicLink();
    return entry.isDirectory() || (isLink && statSync(path.join(parent, entry.name), { throwIfNoEntry: false })?.isDirectory() === true);
  }

  #isRepository(folder: string): boolean {
    const isAskedFor = ASKED_FOR_FOLDERS.some((name) => folder === path.join(homedir(), name));
    return !isAskedFor && existsSync(path.join(folder, '.git'));
  }
}
