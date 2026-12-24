import { type PullRequest, type RepositoryDiff, githubNameOf } from '@cortex/protocol';

import type { DbClient } from '../platform/database/client.ts';
import { AppError } from '../platform/errors/app.error.ts';
import { ConflictError } from '../platform/errors/conflict.error.ts';
import { KeyedQueue } from '../platform/lib/keyed-queue.ts';
import { logger } from '../platform/logger.ts';
import type { GitService } from '../project/git.service.ts';
import type { GithubService } from '../project/github.service.ts';
import { ThreadPullRequestDao } from './storage/thread-pull-request.dao.ts';
import type { ThreadPullRequestModel } from './storage/thread-pull-request.schema.ts';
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

/**
 * The pull requests of the threads: an agent proposes one, which changes nothing outside this computer, and only the user has it pushed and
 * opened. They say up to which commit, so nothing they were not shown leaves the computer.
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

  /** What a thread changed in each of its repositories, with the pull request it has there. */
  async diffOf(threadId: string): Promise<RepositoryDiff[]> {
    const diffs = await this.#worktreeService.diffOf(threadId);
    return Promise.all(diffs.map(async (diff) => ({ ...diff, pullRequest: await this.#find(threadId, diff.name) })));
  }

  /**
   * Keeps what an agent proposes, for the user to look at, in place of what it proposed before. Throws `ConflictError`, which tells the
   * agent why, when it could not be opened anyway.
   */
  propose(threadId: string, { repository, title, body }: PullRequestProposal): Promise<ThreadPullRequestModel> {
    return this.#forThread.run(threadId, async () => {
      const { repositoryFolder, branch, startCommit } = this.#worktreeService.get(threadId, repository);
      const address = await this.#gitService.remoteUrl(repositoryFolder);
      const wanted = address?.includes('github.com') === true ? githubNameOf(address) : null;
      if (wanted === null) {
        throw new ConflictError(`${repository} is not from GitHub, and only there can a pull request be opened`);
      }
      const commit = await this.#gitService.lastCommit(repositoryFolder, branch);
      const count = await this.#gitService.countCommits(repositoryFolder, startCommit, commit);
      if (count === 0) {
        throw new ConflictError(`Nothing is committed in ${repository} yet`);
      }
      const { name: githubName, canPush } = await this.#githubService.find(wanted);
      if (!canPush) {
        throw new ConflictError(`The GitHub login of the user may not push to ${githubName}`);
      }
      const open = await this.#githubService.findPullRequest(githubName, branch);
      if (open && this.#pullRequestDao.get({ threadId, name: repository })?.number === open.number) {
        throw new ConflictError(
          `Pull request #${String(open.number)} of it is open already: ${open.url}. The user has a button to push new commits to it`
        );
      }
      const base = await this.#gitService.startingBranch(repositoryFolder);
      return this.#pullRequestDao.replace({ threadId, name: repository, title, body, githubName, base });
    });
  }

  /**
   * Pushes the thread's branch up to the commit the user was shown, and opens the pull request when it is not open yet. Throws
   * `ConflictError`, which says why, when it cannot, and when the proposal or the commit is not the latest by now.
   */
  push(threadId: string, id: string, commit: string): Promise<void> {
    return this.#forThread.run(threadId, async () => {
      const { name, title, body, githubName, base, number } = this.#require(threadId, id);
      const { repositoryFolder, branch } = this.#worktreeService.get(threadId, name);
      const last = await this.#gitService.lastCommit(repositoryFolder, branch);
      if (last !== commit) {
        throw new ConflictError('There are new commits by now. Look at them, then try again.');
      }
      // Also one that was opened when the server stopped before it could save that.
      const open = await this.#githubService.findPullRequest(githubName, branch);
      if (number !== null && open?.number !== number) {
        throw new ConflictError(`Pull request #${String(number)} is no longer open. Ask the agent for a new one.`);
      }
      await this.#gitService.push(repositoryFolder, { branch, commit });
      this.#pullRequestDao.update({ id, pushedCommit: commit });
      const opened = open ?? (await this.#githubService.openPullRequest(githubName, { branch, base, title, body }));
      this.#pullRequestDao.update({ id, number: opened.number, url: opened.url });
      logger.info({ threadId, githubName, number: opened.number }, 'pull request pushed');
    });
  }

  /** Forgets what an agent proposed. One that is open stays so on GitHub, and is refused. */
  dismiss(threadId: string, id: string): Promise<void> {
    return this.#forThread.run(threadId, async () => {
      const { number } = this.#require(threadId, id);
      if (number !== null) {
        throw new ConflictError(`Pull request #${String(number)} is open already. Close it on GitHub.`);
      }
      this.#pullRequestDao.delete({ id });
      await Promise.resolve();
    });
  }

  /** What a thread has for one of its worktrees, or `null` when it has none, or when its branch cannot be read. */
  async #find(threadId: string, repository: string): Promise<PullRequest | null> {
    const saved = this.#pullRequestDao.get({ threadId, name: repository });
    if (!saved) {
      return null;
    }
    const { id, title, body, githubName, base, number, url, pushedCommit } = saved;
    try {
      const { repositoryFolder, branch, startCommit } = this.#worktreeService.get(threadId, repository);
      const commit = await this.#gitService.lastCommit(repositoryFolder, branch);
      const unpushedCount = await this.#gitService.countCommits(repositoryFolder, pushedCommit ?? startCommit, commit);
      const opened = number === null || url === null ? null : { number, url };
      return { id, title, body, githubName, base, opened, commit, unpushedCount };
    } catch (err) {
      if (!(err instanceof AppError)) {
        throw err;
      }
      logger.warn({ err, threadId, repository }, 'pull request not read');
      return null;
    }
  }

  #require(threadId: string, id: string): ThreadPullRequestModel {
    const saved = this.#pullRequestDao.find({ threadId, id });
    if (!saved) {
      throw new ConflictError('This pull request was proposed anew, or dismissed. Look at it again.');
    }
    return saved;
  }
}
