import path from 'node:path';

import type { EnvironmentRepository, UnsavedWork } from '@cortex/protocol';

import type { EnvironmentDao } from '../daos/environment.dao.ts';
import type { WorkingCopyDao } from '../daos/working-copy.dao.ts';
import type { EnvironmentRow } from '../db/schemas/environment.schema.ts';
import type { WorkingCopyRow } from '../db/schemas/working-copy.schema.ts';
import { variablesOf } from '../helpers/environment-row.helper.ts';
import { logger } from '../logger.ts';
import type { Repositories } from '../models/repositories.model.ts';
import type { ScriptRunner } from '../models/script-runner.model.ts';
import { SetupError } from '../models/setup-error.model.ts';
import type { Workspace } from '../models/workspace.model.ts';
import { WorkingCopyTurns } from './working-copy-turns.ts';

/** What the registry works with, besides what is saved. */
export interface WorkingCopyTools {
  readonly workspace: Workspace;
  readonly repositories: Repositories;
  readonly scriptRunner: ScriptRunner;
}

interface MakeOptions {
  /** One that exists; null for the main branch of each repository, where an agent starts its own. */
  readonly branch: string | null;
  readonly signal: AbortSignal;
}

function reasonOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Makes the working copies of environments with repositories, knows which branch each is on, and removes them. */
export class WorkingCopyRegistry {
  readonly #environmentDao: EnvironmentDao;
  readonly #workingCopyDao: WorkingCopyDao;
  readonly #tools: WorkingCopyTools;
  /** Who works in each copy, and who waits. */
  readonly turns = new WorkingCopyTurns();
  /** What is done to each base clone, one after the other: git locks it. */
  readonly #queues = new Map<string, Promise<void>>();

  constructor(daos: { readonly environmentDao: EnvironmentDao; readonly workingCopyDao: WorkingCopyDao }, tools: WorkingCopyTools) {
    this.#environmentDao = daos.environmentDao;
    this.#workingCopyDao = daos.workingCopyDao;
    this.#tools = tools;
  }

  /** Clones the repositories that are not there yet, then makes a working copy and removes it, to find out whether that works. */
  async tryOut(environment: EnvironmentRow, signal: AbortSignal): Promise<void> {
    const id = crypto.randomUUID();
    try {
      await this.#fill(environment, id, { branch: null, signal });
    } finally {
      await this.#tools.workspace.removeCopy(environment.folder, id);
    }
  }

  /** Makes a working copy of an environment, and says its id. Throws a `SetupError`, and leaves nothing, when it cannot. */
  async make(environment: EnvironmentRow, options: MakeOptions): Promise<string> {
    const id = crypto.randomUUID();
    try {
      await this.#fill(environment, id, options);
      const { repositories } = environment;
      const branch = await this.#readBranch(this.#tools.workspace.copyPath(environment.folder, id), repositories);
      options.signal.throwIfAborted();
      this.#workingCopyDao.create({ id, environmentId: environment.id, repositories, branch });
      return id;
    } catch (err) {
      await this.#tools.workspace.removeCopy(environment.folder, id);
      throw err;
    }
  }

  /**
   * The copy that is on a branch already, for another agent to join: it then sees what is not committed yet. None for a main branch, as
   * that is where copies begin.
   */
  findOn(environmentId: string, branch: string): string | null {
    const copy = this.#workingCopyDao.getByBranch({ environmentId, branch });
    return copy && !copy.repositories.some(({ mainBranch }) => mainBranch === branch) ? copy.id : null;
  }

  /** The branch a copy is on, as last read. */
  branchOf(id: string): string | null {
    return this.#workingCopyDao.get({ id })?.branch ?? null;
  }

  /** The folder an agent starts in: that of the copy, with each repository in a folder of its own. */
  open(id: string): string {
    return this.#find(id).at;
  }

  /** Reads again which branch a copy is on. Whether it is another than before; not when it cannot be read. */
  async refreshBranch(id: string): Promise<boolean> {
    try {
      const { at, copy } = this.#find(id);
      const branch = await this.#readBranch(at, copy.repositories);
      // It can have been removed in the meantime.
      if (branch === copy.branch || !this.#workingCopyDao.get({ id })) {
        return false;
      }
      this.#workingCopyDao.update({ id, branch });
      return true;
    } catch (err) {
      logger.warn({ err, workingCopyId: id }, 'branch not read');
      return false;
    }
  }

  /** What would be lost with a copy. */
  async unsavedWork(id: string): Promise<UnsavedWork> {
    const { at, copy } = this.#find(id);
    const all = await Promise.all(copy.repositories.map(({ folder }) => this.#tools.repositories.unsavedWork(path.join(at, folder))));
    return {
      changedFiles: all.reduce((sum, { changedFiles }) => sum + changedFiles, 0),
      unpushedCommits: all.reduce((sum, { unpushedCommits }) => sum + unpushedCommits, 0)
    };
  }

  /** Removes a copy with all that is in it. */
  async remove(id: string): Promise<void> {
    const { folder } = this.#find(id);
    this.#workingCopyDao.delete({ id });
    try {
      await this.#tools.workspace.removeCopy(folder, id);
    } catch (err) {
      logger.error({ err, workingCopyId: id }, 'working copy not removed');
    }
  }

  async #fill(environment: EnvironmentRow, id: string, { branch, signal }: MakeOptions): Promise<void> {
    const { repositories, scriptRunner, workspace } = this.#tools;
    const copy = workspace.copyPath(environment.folder, id);
    const bases = environment.repositories.map((repository) => ({
      ...repository,
      from: workspace.basePath(environment.folder, repository.folder)
    }));
    for (const { fullName, from } of bases) {
      await this.#updateBase(fullName, from, signal);
    }
    const having = branch === null ? [] : await Promise.all(bases.map(({ from }) => repositories.hasBranch(from, branch)));
    if (branch !== null && !having.includes(true)) {
      throw new SetupError(`There is no branch ${branch} any longer.`);
    }
    for (const [index, { fullName, folder, mainBranch, from }] of bases.entries()) {
      const startOn = branch !== null && having[index] === true ? branch : mainBranch;
      try {
        await repositories.copy({ fullName, from, to: path.join(copy, folder), branch: startOn, signal });
      } catch (err) {
        throw new SetupError(`${fullName} could not be copied.\n${reasonOf(err)}`, { cause: err });
      }
    }
    if (environment.setupScript !== '') {
      const { isOk, output } = await scriptRunner.run({
        script: environment.setupScript,
        cwd: copy,
        variables: variablesOf(environment),
        signal
      });
      if (!isOk) {
        throw new SetupError(`The setup script failed.\n${output}`);
      }
    }
  }

  async #updateBase(fullName: string, at: string, signal: AbortSignal): Promise<void> {
    const before = this.#queues.get(at) ?? Promise.resolve();
    const work = async (): Promise<void> => {
      signal.throwIfAborted();
      await this.#tools.repositories.clone({ fullName, to: at, signal });
      await this.#tools.repositories.update({ fullName, at, signal });
    };
    const update = before.then(work);
    // The next one waits for this one, and not for it to succeed.
    this.#queues.set(
      at,
      update.catch(() => undefined)
    );
    try {
      await update;
    } catch (err) {
      throw new SetupError(`${fullName} could not be brought here from GitHub.\n${reasonOf(err)}`, { cause: err });
    }
  }

  /** The branch that is not a main one, as that is where the work is. With several repositories they can differ. */
  async #readBranch(at: string, repositories: readonly EnvironmentRepository[]): Promise<string | null> {
    const read = await Promise.all(
      repositories.map(async ({ folder, mainBranch }) => {
        const branch = await this.#tools.repositories.branchOf(path.join(at, folder));
        return { branch, isMain: branch === null || branch === mainBranch };
      })
    );
    const own = read.filter(({ isMain }) => !isMain).map(({ branch }) => branch);
    return [...new Set(own)].join(', ') || (read[0]?.branch ?? null);
  }

  #find(id: string): { readonly at: string; readonly folder: string; readonly copy: WorkingCopyRow } {
    const copy = this.#workingCopyDao.get({ id });
    const environment = copy && this.#environmentDao.get({ id: copy.environmentId });
    if (!environment) {
      throw new SetupError('The files of this thread are gone.');
    }
    return { at: this.#tools.workspace.copyPath(environment.folder, id), folder: environment.folder, copy };
  }
}
