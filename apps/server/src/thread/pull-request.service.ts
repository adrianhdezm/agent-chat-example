import { type PullRequest, type PullRequestPush, type PushPullRequest, type ThreadPullRequests, githubNameOf } from '@cortex/protocol';

import type { DbClient } from '../platform/database/client.ts';
import { AppError } from '../platform/errors/app.error.ts';
import { ConflictError } from '../platform/errors/conflict.error.ts';
import { KeyedQueue } from '../platform/lib/keyed-queue.ts';
import { logger } from '../platform/logger.ts';
import type { GitService } from '../project/git.service.ts';
import type { GithubService } from '../project/github.service.ts';
import { pullRequestText } from './helpers/pull-request-text.helper.ts';
import { ThreadPullRequestDao } from './storage/thread-pull-request.dao.ts';
import type { ThreadPullRequestModel } from './storage/thread-pull-request.schema.ts';
import type { ThreadWorktreeModel } from './storage/thread-worktree.schema.ts';
import type { WorktreeService } from './worktree.service.ts';

export interface PullRequestServiceOptions {
  readonly db: DbClient;
  readonly gitService: GitService;
  readonly githubService: GithubService;
  readonly worktreeService: WorktreeService;
}

/** What an agent asks to have opened as a pull request: its title, and its description in markdown. */
export interface PullRequestProposal {
  readonly repository: string;
  readonly title: string;
  readonly body: string;
}

/** Where a pull request goes. */
type PullRequestTarget = Pick<ThreadPullRequestModel, 'githubName' | 'base'>;

/**
 * The pull requests of the threads. An agent can say what one is to say, which changes nothing outside this computer, and only the user has it
 * pushed and opened, with a proposal or without. They say up to which commit, so nothing they were not shown leaves the computer.
 */
export class PullRequestService {
  readonly #pullRequestDao: ThreadPullRequestDao;
  readonly #gitService: GitService;
  readonly #githubService: GithubService;
  readonly #worktreeService: WorktreeService;
  /** What is done for a thread, one after the other: a second click finds what the first one did. */
  readonly #forThread = new KeyedQueue();

  constructor({ db, gitService, githubService, worktreeService }: PullRequestServiceOptions) {
    this.#pullRequestDao = new ThreadPullRequestDao(db);
    this.#gitService = gitService;
    this.#githubService = githubService;
    this.#worktreeService = worktreeService;
  }

  /** Those of a thread, each as far as it is on GitHub by now, and what could be pushed. */
  async listOf(threadId: string): Promise<ThreadPullRequests> {
    const error = await this.#readStates(threadId);
    const worktrees = this.#worktreeService.listOf(threadId);
    const found = await Promise.all(worktrees.map((worktree) => this.#findPush(worktree)));
    const opened = this.#pullRequestDao
      .listByThread({ threadId })
      .flatMap(({ name: repository, githubName, number, title, url, state }): PullRequest[] =>
        state === 'proposed' || number === null || url === null ? [] : [{ repository, githubName, number, title, url, state }]
      );
    return { opened, pushes: found.filter((push) => push !== null), error };
  }

  /**
   * Keeps what an agent proposes a pull request is to say, in place of what it proposed before. Throws `ConflictError`, which tells the agent
   * why, when it could not be opened anyway.
   */
  propose(threadId: string, { repository, title, body }: PullRequestProposal): Promise<ThreadPullRequestModel> {
    return this.#forThread.run(threadId, async () => {
      const worktree = this.#worktreeService.get(threadId, repository);
      const target = await this.#targetOf(worktree);
      await this.#readStates(threadId);
      const current = this.#pullRequestDao.getCurrent(worktree);
      if (current !== null && current.state !== 'proposed') {
        throw new ConflictError(
          `Pull request #${String(current.number)} of it is open already: ${String(current.url)}. The user has a button to push new commits to it`
        );
      }
      return this.#pullRequestDao.propose({ threadId, name: repository, title, body, ...target });
    });
  }

  /**
   * Pushes the thread's branch up to the commit the user was shown, and opens the pull request when it is not open yet. Throws
   * `ConflictError`, which says why, when it cannot, and when the pull request or the commit is not the latest by now.
   */
  push(threadId: string, { repository, pullRequestId, commit }: PushPullRequest): Promise<void> {
    return this.#forThread.run(threadId, async () => {
      const worktree = this.#worktreeService.get(threadId, repository);
      const { repositoryFolder, branch } = worktree;
      const current = this.#pullRequestDao.getCurrent(worktree);
      const last = await this.#gitService.lastCommit(repositoryFolder, branch);
      if (last !== commit || (current?.id ?? null) !== pullRequestId) {
        throw new ConflictError('The pull request has changed by now. Look at it, then try again.');
      }
      const { title, body, githubName, base } = current ?? (await this.#fromCommits(worktree, commit));
      // Also one that was opened when the server stopped before it could save that.
      const open = await this.#githubService.findPullRequest(githubName, branch);
      if (current && current.number !== null && open?.number !== current.number) {
        throw new ConflictError(`Pull request #${String(current.number)} is no longer open. What is committed since needs another one.`);
      }
      await this.#gitService.push(repositoryFolder, { branch, commit });
      const { number, url, state } = open ?? (await this.#githubService.openPullRequest(githubName, { branch, base, title, body }));
      const { id } = current ?? this.#pullRequestDao.propose({ threadId, name: repository, title, body, githubName, base });
      this.#pullRequestDao.update({ id, number, url, state, pushedCommit: commit });
      logger.info({ threadId, githubName, number }, 'pull request pushed');
    });
  }

  /** Asks GitHub how far those of a thread are that can still change. Gives why it could not be asked, or `null` when it was. */
  async #readStates(threadId: string): Promise<string | null> {
    const errors = await Promise.all(
      this.#pullRequestDao.listByThread({ threadId }).map(async ({ id, githubName, number, state: before }) => {
        if (number === null || before === 'merged') {
          return null;
        }
        try {
          const { state } = await this.#githubService.readPullRequest(githubName, number);
          this.#pullRequestDao.update({ id, state });
          return null;
        } catch (err) {
          if (!(err instanceof AppError)) {
            throw err;
          }
          logger.warn({ err, githubName, number }, 'pull request not read');
          return err.clientMessage;
        }
      })
    );
    return errors.find((error) => error !== null) ?? null;
  }

  /** The pull request of a worktree up to a commit when its agent proposed nothing. */
  async #fromCommits(worktree: ThreadWorktreeModel, commit: string): Promise<PullRequestTarget & Omit<PullRequestProposal, 'repository'>> {
    const target = await this.#targetOf(worktree);
    const messages = await this.#gitService.messagesOf(worktree.repositoryFolder, this.#pushedCommitOf(worktree), commit);
    return { ...pullRequestText(messages), ...target };
  }

  /** Where a pull request of a worktree would go. Throws `ConflictError`, which says why, when there can be none. */
  async #targetOf(worktree: ThreadWorktreeModel): Promise<PullRequestTarget> {
    const { name, repositoryFolder, branch } = worktree;
    const wanted = await this.#githubNameOf(repositoryFolder);
    if (wanted === null) {
      throw new ConflictError(`${name} is not from GitHub, and only there can a pull request be opened`);
    }
    const count = await this.#gitService.countCommits(repositoryFolder, this.#pushedCommitOf(worktree), `refs/heads/${branch}`);
    if (count === 0) {
      throw new ConflictError(`Nothing new is committed in ${name}`);
    }
    const { name: githubName, canPush } = await this.#githubService.find(wanted);
    if (!canPush) {
      throw new ConflictError(`Your GitHub login may not push to ${githubName}`);
    }
    return { githubName, base: await this.#gitService.startingBranch(repositoryFolder) };
  }

  /** What a repository is called on GitHub, by its remote, or `null` when it is not from there. */
  async #githubNameOf(repositoryFolder: string): Promise<string | null> {
    const address = await this.#gitService.remoteUrl(repositoryFolder);
    return address?.includes('github.com') === true ? githubNameOf(address) : null;
  }

  /** From where on the commits of a worktree are in no pull request yet that is open or merged. */
  #pushedCommitOf(worktree: ThreadWorktreeModel): string | null {
    return this.#pullRequestDao.getPushedCommit(worktree) ?? worktree.startCommit;
  }

  /** What could be pushed of a worktree, or `null` when there is nothing, it is not from GitHub, or its branch cannot be read. */
  async #findPush(worktree: ThreadWorktreeModel): Promise<PullRequestPush | null> {
    const { name: repository, repositoryFolder, branch } = worktree;
    try {
      const from = this.#pushedCommitOf(worktree);
      const commit = await this.#gitService.lastCommit(repositoryFolder, branch);
      const commitCount = await this.#gitService.countCommits(repositoryFolder, from, commit);
      const current = this.#pullRequestDao.getCurrent(worktree);
      const githubName = current?.githubName ?? (await this.#githubNameOf(repositoryFolder));
      if (commitCount === 0 || githubName === null) {
        return null;
      }
      if (current) {
        return { repository, githubName, pullRequestId: current.id, number: current.number, title: current.title, commit, commitCount };
      }
      const messages = await this.#gitService.messagesOf(repositoryFolder, from, commit);
      const { title } = pullRequestText(messages);
      return { repository, githubName, pullRequestId: null, number: null, title, commit, commitCount };
    } catch (err) {
      if (!(err instanceof AppError)) {
        throw err;
      }
      logger.warn({ err, repositoryFolder, branch }, 'commits to push not read');
      return null;
    }
  }
}
