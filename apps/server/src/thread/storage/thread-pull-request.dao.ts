import { and, eq } from 'drizzle-orm';

import type { DbClient } from '../../platform/database/client.ts';
import {
  type CreateThreadPullRequestInput,
  type ThreadPullRequestModel,
  type UpdateThreadPullRequestInput,
  threadPullRequest
} from './thread-pull-request.schema.ts';

/** The pull requests of the threads, at most one for each worktree. */
export class ThreadPullRequestDao {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  get({ threadId, name }: Pick<ThreadPullRequestModel, 'threadId' | 'name'>): ThreadPullRequestModel | null {
    const ofWorktree = and(eq(threadPullRequest.threadId, threadId), eq(threadPullRequest.name, name));
    return this.#db.select().from(threadPullRequest).where(ofWorktree).get() ?? null;
  }

  find({ threadId, id }: Pick<ThreadPullRequestModel, 'threadId' | 'id'>): ThreadPullRequestModel | null {
    const ofThread = and(eq(threadPullRequest.threadId, threadId), eq(threadPullRequest.id, id));
    return this.#db.select().from(threadPullRequest).where(ofThread).get() ?? null;
  }

  /** Saves one in place of that the worktree had. */
  replace(input: CreateThreadPullRequestInput): ThreadPullRequestModel {
    const { threadId, name } = input;
    return this.#db.transaction((tx) => {
      tx.delete(threadPullRequest)
        .where(and(eq(threadPullRequest.threadId, threadId), eq(threadPullRequest.name, name)))
        .run();
      return tx.insert(threadPullRequest).values(input).returning().get();
    });
  }

  update({ id, ...changes }: UpdateThreadPullRequestInput): void {
    this.#db.update(threadPullRequest).set(changes).where(eq(threadPullRequest.id, id)).run();
  }

  delete({ id }: Pick<ThreadPullRequestModel, 'id'>): void {
    this.#db.delete(threadPullRequest).where(eq(threadPullRequest.id, id)).run();
  }
}
