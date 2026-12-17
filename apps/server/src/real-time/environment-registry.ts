import type { EnvironmentChanges, NewEnvironment } from '@cortex/protocol';

import type { EnvironmentDao } from '../daos/environment.dao.ts';
import type { CreateEnvironmentInput, EnvironmentRow } from '../db/schemas/environment.schema.ts';
import { folderFrom } from '../helpers/environment-row.helper.ts';
import { ConflictError } from '../models/conflict-error.model.ts';
import { NotFoundError } from '../models/error.model.ts';
import type { Workspace } from '../models/workspace.model.ts';
import type { LiveThreadRegistry } from './live-thread-registry.ts';

/** What changes the environments a thread can be in, each with its folder, and tells who shows them. */
export class EnvironmentRegistry {
  readonly #environmentDao: EnvironmentDao;
  readonly #workspace: Workspace;
  readonly #liveThreadRegistry: LiveThreadRegistry;
  readonly #listeners = new Set<() => void>();

  constructor(environmentDao: EnvironmentDao, workspace: Workspace, liveThreadRegistry: LiveThreadRegistry) {
    this.#environmentDao = environmentDao;
    this.#workspace = workspace;
    this.#liveThreadRegistry = liveThreadRegistry;
  }

  /** Calls the listener when an environment is created or changed. */
  onEnvironmentsChange(listener: () => void): void {
    this.#listeners.add(listener);
  }

  create(input: NewEnvironment): EnvironmentRow {
    this.#requireFreeName(input.name);
    const folder = folderFrom(input.name);
    if (folder === '') {
      throw new ConflictError('The name needs a letter from a to z or a digit, for the folder');
    }
    // An environment's folder may not be on the disk yet. One on the disk may not be ours: it would let agents loose on someone's files.
    const isTaken = this.#environmentDao.listAll().some((environment) => environment.folder === folder);
    if (isTaken || !this.#workspace.create(folder)) {
      throw new ConflictError(`There is already a folder ${folder} in the workspace`);
    }
    const created = this.#save({ ...input, folder });
    this.#notify();
    return created;
  }

  /** Changes an environment for the threads to come; those in it only see its new name, and its variables the next time they start. */
  update(id: string, { isArchived, ...changes }: EnvironmentChanges): EnvironmentRow {
    const environment = this.#environmentDao.get({ id });
    if (!environment) {
      throw new NotFoundError('Environment', id);
    }
    const isRenamed = changes.name !== undefined && changes.name !== environment.name;
    if (environment.isBuiltIn && (isRenamed || isArchived === true)) {
      throw new ConflictError(`${environment.name} is built in, and cannot be renamed or archived`);
    }
    if (changes.name !== undefined) {
      this.#requireFreeName(changes.name, id);
    }
    const archived = isArchived === undefined ? {} : { archivedAt: isArchived ? (environment.archivedAt ?? new Date()) : null };
    const updated = this.#environmentDao.update({ id, ...changes, ...archived });
    if (isRenamed) {
      this.#liveThreadRegistry.renameEnvironment(id, updated.name);
    }
    this.#notify();
    return updated;
  }

  #requireFreeName(name: string, ownId?: string): void {
    const holder = this.#environmentDao.getByName({ name });
    if (holder && holder.id !== ownId) {
      throw new ConflictError(`There is already an environment named ${holder.name}`);
    }
  }

  #save(input: CreateEnvironmentInput): EnvironmentRow {
    try {
      return this.#environmentDao.create(input);
    } catch (err) {
      // Or its name would stay taken.
      this.#workspace.remove(input.folder);
      throw err;
    }
  }

  #notify(): void {
    for (const listener of this.#listeners) {
      listener();
    }
  }
}
