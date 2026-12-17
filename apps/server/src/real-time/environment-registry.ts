import {
  type EnvironmentChanges,
  type EnvironmentRepository,
  type GitHubStatus,
  type NewEnvironment,
  splitRepositoryName
} from '@cortex/protocol';

import type { EnvironmentDao } from '../daos/environment.dao.ts';
import type { CreateEnvironmentInput, EnvironmentRow } from '../db/schemas/environment.schema.ts';
import { folderFrom } from '../helpers/environment-row.helper.ts';
import { logger } from '../logger.ts';
import { ConflictError } from '../models/conflict-error.model.ts';
import { NotFoundError } from '../models/error.model.ts';
import type { GitHub } from '../models/github.model.ts';
import { SetupError } from '../models/setup-error.model.ts';
import type { Workspace } from '../models/workspace.model.ts';
import type { LiveThreadRegistry } from './live-thread-registry.ts';
import type { WorkingCopyRegistry } from './working-copy-registry.ts';

/** What the registry works with, besides what is saved. */
export interface EnvironmentTools {
  readonly workspace: Workspace;
  readonly gitHub: GitHub;
  readonly workingCopyRegistry: WorkingCopyRegistry;
  readonly liveThreadRegistry: LiveThreadRegistry;
}

const GITHUB_PROBLEM: Record<Exclude<GitHubStatus['status'], 'ready'>, (host: string) => string> = {
  not_installed: () => 'Repositories need gh, which is not installed: https://cli.github.com',
  logged_out: (host) => `gh has no login for ${host}: run "gh auth login --hostname ${host}" in a terminal`,
  unreachable: (host) => `${host} does not answer. Try again later`
};

/** Throws when the changes are more than the default environment allows. */
function requireAllowed({ name }: EnvironmentRow, changes: EnvironmentChanges): void {
  const isRenamed = changes.name !== undefined && changes.name !== name;
  if (isRenamed || changes.isArchived === true || (changes.repositories?.length ?? 0) > 0) {
    throw new ConflictError(`${name} is built in, and cannot be renamed, archived or given repositories`);
  }
}

function folderOf(fullName: string): string {
  return fullName.slice(fullName.lastIndexOf('/') + 1);
}

/** What changes the environments a thread can be in, each with its folder, and tells who shows them. */
export class EnvironmentRegistry {
  readonly #environmentDao: EnvironmentDao;
  readonly #tools: EnvironmentTools;
  readonly #listeners = new Set<() => void>();
  /** The setups under way, each with what stops it. */
  readonly #setups = new Map<string, AbortController>();

  constructor(environmentDao: EnvironmentDao, tools: EnvironmentTools) {
    this.#environmentDao = environmentDao;
    this.#tools = tools;
  }

  /** Calls the listener when an environment is created or changed. */
  onEnvironmentsChange(listener: () => void): void {
    this.#listeners.add(listener);
  }

  /** Ends as failed the setups that were under way when the server stopped. Called once, at start. */
  endInterruptedSetups(): void {
    const interrupted = this.#environmentDao.listAll().filter(({ setupStatus }) => setupStatus === 'setting_up');
    for (const { id } of interrupted) {
      this.#environmentDao.update({ id, setupStatus: 'failed', setupError: 'The server stopped during the setup.' });
    }
  }

  /** Stops the setups under way. */
  closeAll(): void {
    for (const setup of this.#setups.values()) {
      setup.abort();
    }
  }

  /** Creates an environment, and sets it up when it has repositories: that goes on after this has answered. */
  async create({ repositories: names, ...input }: NewEnvironment): Promise<EnvironmentRow> {
    const repositories = await this.#findRepositories(names, []);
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
    const created = this.#save({ ...input, repositories, folder });
    return repositories.length > 0 ? this.setUp(created.id) : this.#tell(created);
  }

  /** Changes an environment for the threads to come; those in it only see its new name, and its variables the next time they start. */
  async update(id: string, { isArchived, repositories: names, ...changes }: EnvironmentChanges): Promise<EnvironmentRow> {
    const before = this.#get(id);
    if (before.isBuiltIn) {
      requireAllowed(before, { isArchived, repositories: names, ...changes });
    }
    const repositories = names === undefined ? before.repositories : await this.#findRepositories(names, before.repositories);
    if (changes.name !== undefined) {
      this.#requireFreeName(changes.name, id);
    }
    const archived = isArchived === undefined ? {} : { archivedAt: isArchived ? (before.archivedAt ?? new Date()) : null };
    const updated = this.#environmentDao.update({ id, ...changes, ...archived, repositories });
    if (updated.name !== before.name) {
      this.#tools.liveThreadRegistry.renameEnvironment(id, updated.name);
    }
    const isAdded = repositories.some(({ fullName }) => !before.repositories.some((repository) => repository.fullName === fullName));
    const isEmptied = repositories.length === 0 && before.repositories.length > 0;
    return isAdded || isEmptied || updated.setupScript !== before.setupScript ? this.setUp(id) : this.#tell(updated);
  }

  /** Sets an environment up, from the start when that is under way. It can have no new threads until that has worked. */
  setUp(id: string): EnvironmentRow {
    const environment = this.#get(id);
    this.#setups.get(id)?.abort();
    if (environment.repositories.length === 0) {
      return this.#tell(this.#environmentDao.update({ id, setupStatus: 'ready', setupError: '' }));
    }
    const setup = new AbortController();
    this.#setups.set(id, setup);
    void this.#runSetup(environment, setup);
    return this.#tell(this.#environmentDao.update({ id, setupStatus: 'setting_up', setupError: '' }));
  }

  async #runSetup(environment: EnvironmentRow, setup: AbortController): Promise<void> {
    const { id } = environment;
    const end = (setupStatus: 'ready' | 'failed', setupError = ''): void => {
      // Another one took its place, or the server stops.
      if (!setup.signal.aborted) {
        this.#setups.delete(id);
        this.#tell(this.#environmentDao.update({ id, setupStatus, setupError }));
      }
    };
    try {
      await this.#tools.workingCopyRegistry.tryOut(environment, setup.signal);
      end('ready');
    } catch (err) {
      if (!(err instanceof SetupError)) {
        logger.error({ err, environmentId: id }, 'setup failed');
      }
      end('failed', err instanceof SetupError ? err.message : 'The setup failed. The server’s log says more.');
    }
  }

  /** The repositories by these names, as GitHub has them: those of the environment stay as they are. Throws when one cannot be read. */
  async #findRepositories(names: readonly string[], known: readonly EnvironmentRepository[]): Promise<EnvironmentRepository[]> {
    const found: EnvironmentRepository[] = [];
    for (const name of names) {
      const same = known.find(({ fullName }) => fullName.toLowerCase() === name.toLowerCase());
      const repository = same ?? (await this.#askGitHub(name));
      const taken = [...known, ...found].some(({ folder }) => folder.toLowerCase() === folderOf(repository.fullName).toLowerCase());
      found.push(same ?? { ...repository, folder: taken ? repository.fullName.replaceAll('/', '-') : folderOf(repository.fullName) });
    }
    return found;
  }

  async #askGitHub(name: string): Promise<Pick<EnvironmentRepository, 'fullName' | 'mainBranch'>> {
    const { gitHub } = this.#tools;
    const { host } = splitRepositoryName(name);
    const { status } = await gitHub.status(host);
    if (status !== 'ready') {
      throw new ConflictError(GITHUB_PROBLEM[status](host));
    }
    const repository = await gitHub.repository(name);
    if (!repository) {
      throw new ConflictError(`${name} is not there, or the account of gh may not see it`);
    }
    return { fullName: repository.fullName, mainBranch: repository.mainBranch };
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
