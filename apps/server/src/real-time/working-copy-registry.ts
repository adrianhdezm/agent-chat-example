import type { EnvironmentDao } from '../daos/environment.dao.ts';
import type { WorkingCopyDao } from '../daos/working-copy.dao.ts';
import { logger } from '../logger.ts';
import { NotFoundError } from '../models/error.model.ts';
import type { Workspace } from '../models/workspace.model.ts';

/** Makes the working copies of threads, says where each is, and removes them. */
export class WorkingCopyRegistry {
  readonly #environmentDao: EnvironmentDao;
  readonly #workingCopyDao: WorkingCopyDao;
  readonly #workspace: Workspace;

  constructor(daos: { readonly environmentDao: EnvironmentDao; readonly workingCopyDao: WorkingCopyDao }, workspace: Workspace) {
    this.#environmentDao = daos.environmentDao;
    this.#workingCopyDao = daos.workingCopyDao;
    this.#workspace = workspace;
  }

  /** Makes a working copy in an environment, and says its id. Its folder is there once it is opened. */
  make(environmentId: string): string {
    return this.#workingCopyDao.create({ id: crypto.randomUUID(), environmentId }).id;
  }

  /** The folder an agent starts in. */
  open(id: string): string {
    return this.#workspace.openCopy(this.#folderOf(id), id);
  }

  /** Removes a copy with all that is in it. */
  async remove(id: string): Promise<void> {
    const folder = this.#folderOf(id);
    this.#workingCopyDao.delete({ id });
    try {
      await this.#workspace.removeCopy(folder, id);
    } catch (err) {
      logger.error({ err, workingCopyId: id }, 'working copy not removed');
    }
  }

  /** The folder of the environment a copy is in. */
  #folderOf(id: string): string {
    const copy = this.#workingCopyDao.get({ id });
    const environment = copy && this.#environmentDao.get({ id: copy.environmentId });
    if (!environment) {
      throw new NotFoundError('Working copy', id);
    }
    return environment.folder;
  }
}
