import type { NewEnvironment } from '@cortex/protocol';

import type { EnvironmentDao } from '../daos/environment.dao.ts';
import type { EnvironmentRow } from '../db/schemas/environment.schema.ts';
import { folderFrom } from '../helpers/environment-row.helper.ts';
import { ConflictError } from '../models/conflict-error.model.ts';
import type { Workspace } from '../models/workspace.model.ts';

/** What changes the environments a thread can be in, each with its folder, and tells who shows them. */
export class EnvironmentRegistry {
  readonly #environmentDao: EnvironmentDao;
  readonly #workspace: Workspace;
  readonly #listeners = new Set<() => void>();

  constructor(environmentDao: EnvironmentDao, workspace: Workspace) {
    this.#environmentDao = environmentDao;
    this.#workspace = workspace;
  }

  /** Calls the listener when an environment is created. */
  onEnvironmentsChange(listener: () => void): void {
    this.#listeners.add(listener);
  }

  create({ name }: NewEnvironment): EnvironmentRow {
    const holder = this.#environmentDao.getByName({ name });
    if (holder) {
      throw new ConflictError(`There is already an environment named ${holder.name}`);
    }
    const folder = folderFrom(name);
    if (folder === '') {
      throw new ConflictError('The name needs a letter from a to z or a digit, for the folder');
    }
    // An environment's folder may not be on the disk yet. One on the disk may not be ours: it would let agents loose on someone's files.
    const isTaken = this.#environmentDao.listAll().some((environment) => environment.folder === folder);
    if (isTaken || !this.#workspace.create(folder)) {
      throw new ConflictError(`There is already a folder ${folder} in the workspace`);
    }
    const created = this.#save(name, folder);
    for (const listener of this.#listeners) {
      listener();
    }
    return created;
  }

  #save(name: string, folder: string): EnvironmentRow {
    try {
      return this.#environmentDao.create({ name, folder });
    } catch (err) {
      // Or its name would stay taken.
      this.#workspace.remove(folder);
      throw err;
    }
  }
}
