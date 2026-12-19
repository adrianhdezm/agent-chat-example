import type { EnvironmentChanges, NewEnvironment } from '@cortex/protocol';

import type { EnvironmentDao } from '../daos/environment.dao.ts';
import type { CreateEnvironmentInput, EnvironmentRow } from '../db/schemas/environment.schema.ts';
import { folderFrom } from '../helpers/environment-row.helper.ts';
import { ConflictError } from '../models/conflict-error.model.ts';
import { NotFoundError } from '../models/error.model.ts';
import type { Workspace } from '../models/workspace.model.ts';
import type { LiveThreadRegistry } from './live-thread-registry.ts';

/** What the registry works with, besides what is saved. */
export interface EnvironmentTools {
  readonly workspace: Workspace;
  readonly liveThreadRegistry: LiveThreadRegistry;
}

/** Throws when the changes are more than the default environment allows. */
function requireAllowed({ name }: EnvironmentRow, changes: EnvironmentChanges): void {
  const isRenamed = changes.name !== undefined && changes.name !== name;
  if (isRenamed || changes.isArchived === true) {
    throw new ConflictError(`${name} is built in, and cannot be renamed or archived`);
  }
}

/** What changes the environments a thread can be in, each with its folder, and tells who shows them. */
export class EnvironmentRegistry {
  readonly #environmentDao: EnvironmentDao;
  readonly #tools: EnvironmentTools;
  readonly #listeners = new Set<() => void>();

  constructor(environmentDao: EnvironmentDao, tools: EnvironmentTools) {
    this.#environmentDao = environmentDao;
    this.#tools = tools;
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
    if (isTaken || !this.#tools.workspace.create(folder)) {
      throw new ConflictError(`There is already a folder ${folder} in the workspace`);
    }
    return this.#tell(this.#save({ ...input, folder }));
  }

  /** Changes an environment for the threads to come; those in it only see its new name, and its variables the next time they start. */
  update(id: string, { isArchived, ...changes }: EnvironmentChanges): EnvironmentRow {
    const before = this.#get(id);
    if (before.isBuiltIn) {
      requireAllowed(before, { isArchived, ...changes });
    }
    if (changes.name !== undefined) {
      this.#requireFreeName(changes.name, id);
    }
    const archived = isArchived === undefined ? {} : { archivedAt: isArchived ? (before.archivedAt ?? new Date()) : null };
    const updated = this.#environmentDao.update({ id, ...changes, ...archived });
    if (updated.name !== before.name) {
      this.#tools.liveThreadRegistry.renameEnvironment(id, updated.name);
    }
    return this.#tell(updated);
  }

  #get(id: string): EnvironmentRow {
    const environment = this.#environmentDao.get({ id });
    if (!environment) {
      throw new NotFoundError('Environment', id);
    }
    return environment;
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
      this.#tools.workspace.remove(input.folder);
      throw err;
    }
  }

  /** Tells whoever shows the environments that one is new or changed, and gives it back. */
  #tell(environment: EnvironmentRow): EnvironmentRow {
    for (const listener of this.#listeners) {
      listener();
    }
    return environment;
  }
}
