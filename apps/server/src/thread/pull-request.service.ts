import { type PullRequest, type PushPullRequest, type RepositoryDiff, githubNameOf } from '@cortex/protocol';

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

  /** What a thread changed in each of its repositories, with the pull request it has there. */
  async diffOf(threadId: string): Promise<RepositoryDiff[]> {
    const diffs = await this.#worktreeService.diffOf(threadId);
    return Promise.all(diffs.map(async (diff) => ({ ...diff, pullRequest: await this.#find(threadId, diff.name) })));
  }

  /**
   * Keeps what an agent proposes a pull request is to say, in place of what it proposed before. Throws `ConflictError`, which tells the agent
   * why, when it could not be opened anyway.
   */
  propose(threadId: string, { repository, title, body }: PullRequestProposal): Promise<ThreadPullRequestModel> {
    return this.#forThread.run(threadId, async () => {
      const worktree = this.#worktreeService.get(threadId, repository);
      const target = await this.#targetOf(worktree);
      const open = await this.#githubService.findPullRequest(target.githubName, worktree.branch);
      if (open && this.#pullRequestDao.get({ threadId, name: repository })?.number === open.number) {
        throw new ConflictError(
          `Pull request #${String(open.number)} of it is open already: ${open.url}. The user has a button to push new commits to it`
        );
      }
      return this.#pullRequestDao.replace({ threadId, name: repository, title, body, ...target });
    });
  }

  /**
   * Pushes the thread's branch up to the commit the user was shown, and opens the pull request when it is not open yet. Throws
   * `ConflictError`, which says why, when it cannot, and when the proposal or the commit is not the latest by now.
   */
  push(threadId: string, { repository, proposalId, commit }: PushPullRequest): Promise<void> {
    return this.#forThread.run(threadId, async () => {
      const worktree = this.#worktreeService.get(threadId, repository);
      const { repositoryFolder, branch } = worktree;
      const saved = this.#pullRequestDao.get({ threadId, name: repository });
      const last = await this.#gitService.lastCommit(repositoryFolder, branch);
      if (last !== commit || (saved?.id ?? null) !== proposalId) {
        throw new ConflictError('The pull request has changed by now. Look at it, then try again.');
      }
      const { title, body, githubName, base } = saved ?? (await this.#fromCommits(worktree, commit));
      // Also one that was opened when the server stopped before it could save that.
      const open = await this.#githubService.findPullRequest(githubName, branch);
      if (saved && saved.number !== null && open?.number !== saved.number) {
        throw new ConflictError(`Pull request #${String(saved.number)} is no longer open. Ask the agent for a new one.`);
      }
      await this.#gitService.push(repositoryFolder, { branch, commit });
      const { number, url } = open ?? (await this.#githubService.openPullRequest(githubName, { branch, base, title, body }));
      const { id } = saved ?? this.#pullRequestDao.replace({ threadId, name: repository, title, body, githubName, base });
      this.#pullRequestDao.update({ id, number, url, pushedCommit: commit });
      logger.info({ threadId, githubName, number }, 'pull request pushed');
    });
  }

  /** The pull request of a worktree up to a commit when its agent proposed nothing. */
  async #fromCommits(worktree: ThreadWorktreeModel, commit: string): Promise<PullRequestTarget & Omit<PullRequestProposal, 'repository'>> {
    const target = await this.#targetOf(worktree);
    const messages = await this.#gitService.messagesOf(worktree.repositoryFolder, worktree.startCommit, commit);
    return { ...pullRequestText(messages), ...target };
  }

  /** Where a pull request of a worktree would go. Throws `ConflictError`, which says why, when there can be none. */
  async #targetOf({ name, repositoryFolder, branch, startCommit }: ThreadWorktreeModel): Promise<PullRequestTarget> {
    const wanted = await this.#githubNameOf(repositoryFolder);
    if (wanted === null) {
      throw new ConflictError(`${name} is not from GitHub, and only there can a pull request be opened`);
    }
    const count = await this.#gitService.countCommits(repositoryFolder, startCommit, `refs/heads/${branch}`);
    if (count === 0) {
      throw new ConflictError(`Nothing is committed in ${name} yet`);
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

  /** The pull request of one of a thread's worktrees, or `null` when there can be none, or its branch cannot be read. */
  async #find(threadId: string, repository: string): Promise<PullRequest | null> {
    try {
      const { repositoryFolder, branch, startCommit } = this.#worktreeService.get(threadId, repository);
      const saved = this.#pullRequestDao.get({ threadId, name: repository });
      const commit = await this.#gitService.lastCommit(repositoryFolder, branch);
      const unpushedCount = await this.#gitService.countCommits(repositoryFolder, saved?.pushedCommit ?? startCommit, commit);
      if (saved) {
        const { id: proposalId, title, githubName, number, url } = saved;
        const opened = number === null || url === null ? null : { number, url };
        return { proposalId, title, githubName, opened, commit, unpushedCount };
      }
      const githubName = unpushedCount === 0 ? null : await this.#githubNameOf(repositoryFolder);
      if (githubName === null) {
        return null;
      }
      const messages = await this.#gitService.messagesOf(repositoryFolder, startCommit, commit);
      return { proposalId: null, title: pullRequestText(messages).title, githubName, opened: null, commit, unpushedCount };
    } catch (err) {
      if (!(err instanceof AppError)) {
        throw err;
      }
      logger.warn({ err, threadId, repository }, 'pull request not read');
      return null;
    }
  }
}
