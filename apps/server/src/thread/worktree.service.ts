import { existsSync, realpathSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';

import type { Repository, RepositoryDiff } from '@cortex/protocol';

import type { DbClient } from '../platform/database/client.ts';
import { AppError } from '../platform/errors/app.error.ts';
import { ConflictError } from '../platform/errors/conflict.error.ts';
import { KeyedQueue } from '../platform/lib/keyed-queue.ts';
import { PendingWork } from '../platform/lib/pending-work.ts';
import { logger } from '../platform/logger.ts';
import type { GitService, MadeCommit } from '../project/git.service.ts';
import type { RepositoryService } from '../project/repository.service.ts';
import type { SetupService } from './setup.service.ts';
import { ThreadWorktreeDao } from './storage/thread-worktree.dao.ts';
import type { ThreadWorktreeModel } from './storage/thread-worktree.schema.ts';
import type { ThreadModel } from './storage/thread.schema.ts';
import { BRANCH_PREFIX } from './thread.constants.ts';
import type { Workspace } from './workspace.service.ts';

export interface WorktreeServiceOptions {
  readonly db: DbClient;
  readonly gitService: GitService;
  readonly repositoryService: RepositoryService;
  readonly workspaceService: Workspace;
  readonly setupService: SetupService;
}

/** Where a repository is, what its worktree is called and what sets that up. */
type RepositoryPlace = Pick<Repository, 'id' | 'name' | 'folder' | 'setupCommand'>;

/** A repository a thread is still to get, and what its worktree is set up with. */
export type MissingRepository = Pick<Repository, 'name' | 'setupCommand'>;

/** What an agent asks to have committed: the message, and the files or folders, by where they are in the repository, when it is not all. */
export interface CommitRequest {
  readonly repository: string;
  readonly message: string;
  readonly files?: readonly string[] | undefined;
}

/** What of a thread says which repositories it is to have. */
type RepositoryUser = Pick<ThreadModel, 'id' | 'projectId' | 'hasBegun'>;

/**
 * The worktrees of the threads: of each repository of a thread's project one, in a folder of its name in the thread's own and on a branch
 * of the thread's. What git keeps of it is in the repository, where no agent can write.
 */
export class WorktreeService {
  readonly #worktreeDao: ThreadWorktreeDao;
  readonly #gitService: GitService;
  readonly #repositoryService: RepositoryService;
  readonly #workspaceService: Workspace;
  readonly #setupService: SetupService;
  /** What is done in a repository, one after the other: two fetches of a branch at once refuse each other. */
  readonly #inRepository = new KeyedQueue();
  /** What is done for a thread, so that its worktrees are not taken away while they are made. */
  readonly #forThread = new KeyedQueue();
  /** What is made and removed, which the server waits for as it closes. */
  readonly #pending = new PendingWork();
  #isClosed = false;

  constructor({ db, gitService, repositoryService, workspaceService, setupService }: WorktreeServiceOptions) {
    this.#worktreeDao = new ThreadWorktreeDao(db);
    this.#gitService = gitService;
    this.#repositoryService = repositoryService;
    this.#workspaceService = workspaceService;
    this.#setupService = setupService;
  }

  /** Those a thread has. Each is in a folder of its name. */
  listOf(threadId: string): ThreadWorktreeModel[] {
    return this.#worktreeDao.listByThread({ threadId }).filter(({ isReady }) => isReady);
  }

  /** The one of a thread by the name of its repository. Throws `ConflictError`, which says which there are, when it has none of that name. */
  get(threadId: string, repository: string): ThreadWorktreeModel {
    const worktrees = this.listOf(threadId);
    const worktree = worktrees.find(({ name }) => name === repository);
    if (!worktree) {
      const names = worktrees.map(({ name }) => name).join(', ');
      throw new ConflictError(`There is no repository ${repository} in this thread. It has: ${names || 'none'}`);
    }
    return worktree;
  }

  /** What a thread changed in each of its worktrees since it got them. One that cannot be read says why, and the others are there still. */
  diffOf(threadId: string): Promise<Omit<RepositoryDiff, 'pullRequest'>[]> {
    return Promise.all(
      this.listOf(threadId).map(async ({ name, folder, repositoryFolder, startCommit }) => {
        try {
          const changes = await this.#gitService.changesIn(repositoryFolder, { folder, commit: startCommit });
          return { name, ...changes, error: null };
        } catch (err) {
          if (!(err instanceof AppError)) {
            throw err;
          }
          logger.warn({ err, folder }, 'changes not read');
          return { name, files: [], fileCount: 0, additions: 0, deletions: 0, commits: [], uncommittedCount: 0, error: err.clientMessage };
        }
      })
    );
  }

  /**
   * Commits what a thread changed in one of its repositories, on the branch of the thread, as the user. Throws `ConflictError`, which says
   * why, when it cannot.
   */
  commit(threadId: string, { repository, message, files }: CommitRequest): Promise<MadeCommit> {
    const committing = this.#forThread.run(threadId, async () => {
      const { repositoryFolder, folder, branch } = this.get(threadId, repository);
      return this.#gitService.commit(repositoryFolder, { folder, branch, message, files });
    });
    // Whoever asked for it hears how it ends.
    this.#pending.add(Promise.allSettled([committing]));
    return committing;
  }

  /**
   * The repositories of its project that a thread has no worktree of, and any whose worktree was not made to the end. None once an agent
   * has started in it: a repository its project is connected to later is for new threads.
   */
  missingFor({ id, projectId, hasBegun }: RepositoryUser): MissingRepository[] {
    if (hasBegun) {
      return [];
    }
    const worktrees = this.#worktreeDao.listByThread({ threadId: id });
    const repositories = projectId === null ? [] : this.#repositoryService.listOfProject(projectId);
    const lacking = repositories.filter(({ name }) => worktrees.every((worktree) => worktree.name !== name || !worktree.isReady));
    // Of one the project was let go of since there is only something to take away.
    const cutShort = worktrees.filter(({ name, isReady }) => !isReady && lacking.every((repository) => repository.name !== name));
    return [...lacking, ...cutShort.map(({ name }) => ({ name, setupCommand: null }))].toSorted((one, other) =>
      one.name.localeCompare(other.name)
    );
  }

  /**
   * Gives a thread a worktree of each repository of its project that it has none of, at the latest of the branch new work starts from. All
   * at once, as each can take a while. Throws `ConflictError`, which says of which repository and why, when it cannot have them all;
   * those it has by then it keeps.
   */
  async addMissing(thread: RepositoryUser, signal: AbortSignal): Promise<void> {
    const { id, projectId } = thread;
    const missing = this.missingFor(thread).map(({ name }) => name);
    const repositories = projectId === null ? [] : this.#repositoryService.listOfProject(projectId);
    const wanted = repositories.filter(({ name }) => missing.includes(name));
    const unready = wanted.find(({ status }) => status !== 'ready');
    if (unready) {
      throw new ConflictError(
        unready.status === 'cloning'
          ? `${unready.name} is still being cloned. Send your message again once it is there.`
          : `${unready.name} could not be cloned. Try that again in the repositories of the project, then send your message again.`
      );
    }
    // As git writes it down, which follows links.
    const realFolder = realpathSync(this.#workspaceService.open(id));
    const adding = this.#forThread.run(id, async () => {
      // Also of a repository the project was let go of since: the agent is not to find half of one.
      const cutShort = this.#worktreeDao.listByThread({ threadId: id }).filter(({ isReady }) => !isReady);
      for (const worktree of cutShort) {
        await rm(worktree.folder, { recursive: true, force: true });
        await this.#takeOut(worktree);
      }
      const added = await Promise.allSettled(
        wanted.map((repository) => this.#add(repository, { threadId: id, threadFolder: realFolder, signal }))
      );
      for (const result of added) {
        if (result.status === 'rejected') {
          throw result.reason;
        }
      }
    });
    // Whoever asked for it hears how it ends.
    this.#pending.add(Promise.allSettled([adding]));
    await adding;
  }

  /**
   * Removes the folder of a thread, and takes its worktrees out of their repositories, with their branches. What cannot be is logged,
   * and tried again as the server next starts.
   */
  removeAll(threadId: string): Promise<void> {
    const removal = this.#forThread.run(threadId, async () => {
      try {
        await this.#workspaceService.remove(threadId);
      } catch (err) {
        logger.error({ err, threadId }, 'files not removed');
        return;
      }
      const worktrees = this.#worktreeDao.listByThread({ threadId });
      for (const worktree of worktrees) {
        await this.#remove(worktree);
      }
    });
    this.#pending.add(removal);
    return removal;
  }

  /** Does so for the threads that are gone, which the server was stopped before it had. */
  async removeLeftOvers(isThere: (threadId: string) => boolean): Promise<void> {
    const gone = this.#worktreeDao.listThreadIds().filter((threadId) => !isThere(threadId));
    for (const threadId of gone) {
      if (this.#isClosed) {
        return;
      }
      await this.removeAll(threadId);
    }
  }

  /** Settles once no worktree is being made or removed. Those still to be are, as the server next starts. */
  async close(): Promise<void> {
    this.#isClosed = true;
    await this.#pending.settled();
  }

  async #add(
    { id: repositoryId, name, folder: repositoryFolder, setupCommand }: RepositoryPlace,
    { threadId, threadFolder, signal }: { readonly threadId: string; readonly threadFolder: string; readonly signal: AbortSignal }
  ): Promise<void> {
    const worktree = await this.#inRepository.run(repositoryFolder, async () => {
      signal.throwIfAborted();
      const folder = path.join(threadFolder, name);
      if (existsSync(folder)) {
        throw new ConflictError(`${name} cannot be put in the thread's folder: there is something of that name in it.`);
      }
      try {
        const { branch: startingBranch, commit } = await this.#gitService.fetchStart(repositoryFolder, signal);
        this.#repositoryService.updateBranch(repositoryId, startingBranch);
        const branch = `${BRANCH_PREFIX}${threadId.slice(0, 8)}`;
        // Saved first, so that whatever happens it is known what to take away.
        const created = this.#worktreeDao.create({ threadId, name, repositoryFolder, folder, branch, startCommit: commit, setupCommand });
        try {
          await this.#gitService.addWorktree(repositoryFolder, { folder, branch, commit }, signal);
        } catch (err) {
          await this.#undo(created);
          throw err;
        }
        return created;
      } catch (err) {
        throw err instanceof AppError ? new ConflictError(`Could not get the latest of ${name}: ${err.clientMessage}`) : err;
      }
    });
    if (setupCommand !== null) {
      await this.#setUp(worktree, setupCommand, signal);
    }
    this.#worktreeDao.markReady(worktree);
  }

  /** Sets a worktree up, which others of the repository do not wait for. One that cannot be is taken away: the next try begins with a new one. */
  async #setUp(worktree: ThreadWorktreeModel, command: string, signal: AbortSignal): Promise<void> {
    try {
      await this.#setupService.run(worktree.folder, command, signal);
    } catch (err) {
      await this.#inRepository.run(worktree.repositoryFolder, () => this.#undo(worktree));
      throw err instanceof AppError ? new ConflictError(`Could not set up ${worktree.name} with "${command}": ${err.clientMessage}`) : err;
    }
  }

  /** Takes away what there is of one that was not made to the end. What fails of that is tried again with the next message. */
  async #undo(worktree: ThreadWorktreeModel): Promise<void> {
    try {
      await rm(worktree.folder, { recursive: true, force: true });
      await this.#takeOut(worktree);
    } catch (err) {
      logger.error({ err, worktree }, 'worktree not undone');
    }
  }

  async #remove(worktree: ThreadWorktreeModel): Promise<void> {
    try {
      await this.#inRepository.run(worktree.repositoryFolder, () => this.#takeOut(worktree));
    } catch (err) {
      logger.error({ err, worktree }, 'worktree not removed');
    }
  }

  /** Has the repository forget it. Fails while that is not there, as on a disk that is not mounted: what it knows of the worktree is still in it. */
  async #takeOut(worktree: ThreadWorktreeModel): Promise<void> {
    await this.#gitService.forgetWorktree(worktree.repositoryFolder, worktree);
    this.#worktreeDao.delete(worktree);
  }
}
