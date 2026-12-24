import { existsSync, readdirSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';

import { type NewRepository, type Repository, type RepositoryChanges, githubNameOf } from '@cortex/protocol';

import type { DbClient } from '../platform/database/client.ts';
import { AppError } from '../platform/errors/app.error.ts';
import { ConflictError } from '../platform/errors/conflict.error.ts';
import { NotFoundError } from '../platform/errors/not-found.error.ts';
import { Emitter } from '../platform/lib/emitter.ts';
import { resolveFolder } from '../platform/lib/folder.ts';
import { isWithin } from '../platform/lib/is-within.ts';
import { KeyedQueue } from '../platform/lib/keyed-queue.ts';
import { PendingWork } from '../platform/lib/pending-work.ts';
import { logger } from '../platform/logger.ts';
import type { GitService } from './git.service.ts';
import type { GithubService } from './github.service.ts';
import { CLONE_CUT_SHORT_MESSAGE } from './project.constants.ts';
import { ProjectDao } from './storage/project.dao.ts';
import { RepositoryDao } from './storage/repository.dao.ts';
import { toRepository } from './storage/repository.mapper.ts';
import type { CreateRepositoryInput, RepositoryModel } from './storage/repository.schema.ts';

export interface RepositoryServiceOptions {
  readonly db: DbClient;
  readonly gitService: GitService;
  readonly githubService: GithubService;
  /** Where a repository is cloned to when nobody says where. */
  readonly clonesFolder: string;
  /** The folders agents can write in. A repository there could be given settings that have the server's git run a program. */
  readonly agentFolders: readonly string[];
}

/**
 * The repositories the projects are connected to: the only way to connect one or let go of it. Each is a folder of the user's, which is
 * theirs: Cortex can clone one into it, and never deletes it.
 */
export class RepositoryService {
  readonly #projectDao: ProjectDao;
  readonly #repositoryDao: RepositoryDao;
  readonly #options: Omit<RepositoryServiceOptions, 'db'>;
  readonly #changes = new Emitter();
  /** What ends each clone under way, by the id of its repository. */
  readonly #clones = new Map<string, AbortController>();
  /** The clones into one folder, one after the other: the next finds what the one before it made. */
  readonly #inFolder = new KeyedQueue();
  readonly #pending = new PendingWork();

  constructor({ db, ...options }: RepositoryServiceOptions) {
    this.#projectDao = new ProjectDao(db);
    this.#repositoryDao = new RepositoryDao(db);
    this.#options = options;
  }

  /** Says of each clone the server was last stopped in that it failed. Called once, as the server starts. */
  start(): void {
    for (const { id, status } of this.#repositoryDao.listAll()) {
      if (status === 'cloning') {
        this.#repositoryDao.update({ id, status: 'failed', error: CLONE_CUT_SHORT_MESSAGE });
      }
    }
  }

  /** Ends the clones under way, and settles once they have. */
  async close(): Promise<void> {
    for (const clone of this.#clones.values()) {
      clone.abort();
    }
    await this.#pending.settled();
  }

  /** Calls the listener when a project is connected to a repository or let go of one, and when a clone ends. */
  onRepositoriesChange(listener: () => void): void {
    this.#changes.on(listener);
  }

  /** The repositories of a project as they are saved, by name. */
  listOfProject(projectId: string): RepositoryModel[] {
    return this.#repositoryDao.listByProject({ projectId });
  }

  /**
   * Connects a project to a repository. One on GitHub is given back while it is cloned; how that ends, the listeners hear. Throws
   * `NotFoundError` when there is no such project, and `ConflictError`, which says why, when it cannot be connected.
   */
  async connect(projectId: string, wanted: NewRepository): Promise<Repository> {
    this.#requireProject(projectId);
    const setupCommand = wanted.setupCommand === undefined || wanted.setupCommand === '' ? null : wanted.setupCommand;
    if (wanted.from === 'folder') {
      const input = await this.#readFolder(wanted.folder);
      await this.#requireOther(projectId, input.folder);
      return this.#save(projectId, { ...input, setupCommand, status: 'ready' });
    }
    const { name: githubName, canPush } = await this.#options.githubService.find(wanted.name);
    const name = path.basename(githubName);
    const folder =
      wanted.parentFolder === undefined
        ? path.join(this.#options.clonesFolder, githubName)
        : path.join(resolveFolder('/', wanted.parentFolder), name);
    this.#requireOwnFolder(folder);
    const connected = this.#save(projectId, { name, folder, githubName, canPush, setupCommand, branch: null, status: 'cloning' });
    this.#startClone(connected.id);
    return connected;
  }

  /** Changes what sets the worktrees of new threads up. Throws `NotFoundError` when there is no such one. */
  update(projectId: string, id: string, { setupCommand }: RepositoryChanges): Repository {
    this.#require(projectId, id);
    const updated = this.#repositoryDao.update({ id, setupCommand: setupCommand === '' ? null : setupCommand });
    this.#changes.emit();
    return toRepository(updated);
  }

  /** Clones a repository again that could not be cloned. Throws `NotFoundError` when there is no such one, `ConflictError` for another. */
  retry(projectId: string, id: string): Repository {
    const { status } = this.#require(projectId, id);
    if (status !== 'failed') {
      throw new ConflictError('This repository has not failed to clone.');
    }
    const updated = this.#repositoryDao.update({ id, status: 'cloning', error: null });
    this.#changes.emit();
    this.#startClone(id);
    return toRepository(updated);
  }

  /**
   * Lets go of a repository, and ends its clone when that is under way. Its folder stays, and the threads that have a worktree of it
   * keep that. Throws `NotFoundError` when there is no such one.
   */
  disconnect(projectId: string, id: string): void {
    this.#require(projectId, id);
    this.#repositoryDao.delete({ id });
    this.#clones.get(id)?.abort();
    this.#changes.emit();
  }

  /** Keeps which branch new threads start from, as that is found with each of them: the remote can have another by now. */
  updateBranch(id: string, branch: string): void {
    const saved = this.#repositoryDao.get({ id });
    if (saved && saved.branch !== branch) {
      this.#repositoryDao.update({ id, branch });
      this.#changes.emit();
    }
  }

  /** Ends the clones for a project that is deleted; what is saved of its repositories goes with it. */
  forgetProject(projectId: string): void {
    const repositories = this.listOfProject(projectId);
    for (const { id } of repositories) {
      this.#clones.get(id)?.abort();
    }
  }

  /** What there is to know of a repository in a folder that is there. */
  async #readFolder(wanted: string): Promise<Omit<CreateRepositoryInput, 'projectId' | 'status' | 'setupCommand'>> {
    const { gitService, githubService } = this.#options;
    const given = resolveFolder('/', wanted);
    if (!existsSync(given) || !statSync(given).isDirectory()) {
      throw new ConflictError(`There is no folder ${given} on the computer Cortex runs on.`);
    }
    const { root, gitFolder } = await gitService.foldersOf(given);
    this.#requireOwnFolder(root);
    this.#requireOwnFolder(gitFolder);
    // Asked of the remote, so that one that cannot be reached is refused now, and not with the first thread.
    const branch = await gitService.startingBranch(root);
    const url = await gitService.remoteUrl(root);
    const isOnGithub = url?.includes('github.com') === true;
    const githubName = isOnGithub ? githubNameOf(url) : null;
    const canPush = githubName === null ? null : await this.#mayPush(githubService, githubName);
    return { name: path.basename(root), folder: realpathSync(root), githubName, branch, canPush };
  }

  /**
   * Refuses a second folder of one repository, as a worktree of it is: git keeps the two in one place, where a thread has only one
   * branch of its own.
   */
  async #requireOther(projectId: string, folder: string): Promise<void> {
    const { gitService } = this.#options;
    const { gitFolder } = await gitService.foldersOf(folder);
    const others = this.listOfProject(projectId).filter((other) => other.status === 'ready' && existsSync(other.folder));
    for (const other of others) {
      const folders = await gitService.foldersOf(other.folder);
      if (folders.gitFolder === gitFolder) {
        throw new ConflictError(`This project has that repository already, in ${other.folder}.`);
      }
    }
  }

  /** Whether the login may push, or `null` when GitHub does not say: threads can start from a public repository without one. */
  async #mayPush(githubService: GithubService, githubName: string): Promise<boolean | null> {
    try {
      const { canPush } = await githubService.find(githubName);
      return canPush;
    } catch (err) {
      logger.info({ err, githubName }, 'not known whether it can be pushed to');
      return null;
    }
  }

  #startClone(id: string): void {
    const controller = new AbortController();
    this.#clones.set(id, controller);
    this.#pending.add(this.#clone(id, controller.signal));
  }

  async #clone(id: string, signal: AbortSignal): Promise<void> {
    const { gitService, githubService } = this.#options;
    try {
      const { folder, githubName } = this.#repositoryDao.get({ id }) ?? {};
      if (folder === undefined || githubName == null) {
        return;
      }
      await this.#inFolder.run(folder, async () => {
        const isFree = !existsSync(folder) || (statSync(folder).isDirectory() && readdirSync(folder).length === 0);
        if (isFree) {
          await githubService.clone(githubName, folder, signal);
        } else if (!(await this.#isCloneOf(folder, githubName))) {
          throw new ConflictError(`There is already something else in ${folder}. Clone it into another folder.`);
        }
      });
      const branch = await gitService.startingBranch(folder, signal);
      signal.throwIfAborted();
      this.#repositoryDao.update({ id, status: 'ready', branch });
    } catch (err) {
      // Let go of meanwhile, or the server stops, and says so as it starts again.
      if (signal.aborted) {
        return;
      }
      logger.warn({ err, repositoryId: id }, 'could not clone a repository');
      this.#repositoryDao.update({ id, status: 'failed', error: err instanceof AppError ? err.clientMessage : 'Could not clone it' });
    } finally {
      this.#clones.delete(id);
    }
    this.#changes.emit();
  }

  /** Whether a folder is a clone of that repository on GitHub already: an earlier one of Cortex's, or the user's own. */
  async #isCloneOf(folder: string, githubName: string): Promise<boolean> {
    const { gitService } = this.#options;
    try {
      const { root } = await gitService.foldersOf(folder);
      const url = await gitService.remoteUrl(root);
      return root === realpathSync(folder) && githubNameOf(url ?? '')?.toLowerCase() === githubName.toLowerCase();
    } catch {
      // No repository at all.
      return false;
    }
  }

  #save(projectId: string, input: Omit<CreateRepositoryInput, 'projectId'>): Repository {
    // It may have been deleted while git was asked.
    this.#requireProject(projectId);
    const holder = this.#repositoryDao.getByName({ projectId, name: input.name });
    if (holder) {
      throw new ConflictError(`This project already has a repository named ${holder.name}, in ${holder.folder}.`);
    }
    const created = this.#repositoryDao.create({ projectId, ...input });
    this.#changes.emit();
    return toRepository(created);
  }

  #requireProject(id: string): void {
    if (!this.#projectDao.get({ id })) {
      throw new NotFoundError('Project', id);
    }
  }

  #require(projectId: string, id: string): RepositoryModel {
    const saved = this.#repositoryDao.get({ id });
    if (saved?.projectId !== projectId) {
      throw new NotFoundError('Repository', id);
    }
    return saved;
  }

  #requireOwnFolder(folder: string): void {
    if (isWithin(folder, this.#options.agentFolders)) {
      throw new ConflictError(`Agents can change what is in ${folder}. Choose a folder outside the threads' and the temporary ones.`);
    }
  }
}
