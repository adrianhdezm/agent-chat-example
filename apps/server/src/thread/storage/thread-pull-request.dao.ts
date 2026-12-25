import { and, asc, desc, eq, inArray, isNotNull, ne } from 'drizzle-orm';

import type { DbClient } from '../../platform/database/client.ts';
import {
  type CreateThreadPullRequestInput,
  type ThreadPullRequestModel,
  type UpdateThreadPullRequestInput,
  threadPullRequest
} from './thread-pull-request.schema.ts';

type OfWorktree = Pick<ThreadPullRequestModel, 'threadId' | 'name'>;

/** The pull requests of the threads. Of each worktree at most one is proposed or open, and any number are merged or closed. */
export class ThreadPullRequestDao {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  /** Those of a thread by worktree, the latest first: GitHub counts up. */
  listByThread({ threadId }: Pick<ThreadPullRequestModel, 'threadId'>): ThreadPullRequestModel[] {
    return this.#db
      .select()
      .from(threadPullRequest)
      .where(eq(threadPullRequest.threadId, threadId))
      .orderBy(asc(threadPullRequest.name), desc(threadPullRequest.number))
      .all();
  }

  /** The one of a worktree that is proposed or open. */
  getCurrent({ threadId, name }: OfWorktree): ThreadPullRequestModel | null {
    const isCurrent = inArray(threadPullRequest.state, ['proposed', 'draft', 'ready']);
    const ofWorktree = and(eq(threadPullRequest.threadId, threadId), eq(threadPullRequest.name, name));
    return this.#db.select().from(threadPullRequest).where(and(ofWorktree, isCurrent)).get() ?? null;
  }

  /** The commit a worktree was pushed up to last, for a pull request that is open or merged: those of a closed one can go in another. */
  getPushedCommit({ threadId, name }: OfWorktree): string | null {
    const ofWorktree = and(eq(threadPullRequest.threadId, threadId), eq(threadPullRequest.name, name));
    const row = this.#db
      .select({ pushedCommit: threadPullRequest.pushedCommit })
      .from(threadPullRequest)
      .where(and(ofWorktree, isNotNull(threadPullRequest.pushedCommit), ne(threadPullRequest.state, 'closed')))
      .orderBy(desc(threadPullRequest.number))
      .get();
    return row?.pushedCommit ?? null;
  }

  /** Saves a proposal in place of the one the worktree had. */
  propose(input: CreateThreadPullRequestInput): ThreadPullRequestModel {
    const ofWorktree = and(eq(threadPullRequest.threadId, input.threadId), eq(threadPullRequest.name, input.name));
    return this.#db.transaction((tx) => {
      tx.delete(threadPullRequest)
        .where(and(ofWorktree, eq(threadPullRequest.state, 'proposed')))
        .run();
      return tx.insert(threadPullRequest).values(input).returning().get();
    });
  }

  update({ id, ...changes }: UpdateThreadPullRequestInput): void {
    this.#db.update(threadPullRequest).set(changes).where(eq(threadPullRequest.id, id)).run();
  }
}
