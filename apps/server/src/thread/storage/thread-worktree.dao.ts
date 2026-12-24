import { asc, eq } from 'drizzle-orm';

import type { DbClient } from '../../platform/database/client.ts';
import type { IdInput } from '../../platform/database/dao.interface.ts';
import { type CreateThreadWorktreeInput, type ThreadWorktreeModel, threadWorktree } from './thread-worktree.schema.ts';

export class ThreadWorktreeDao {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  /** The worktrees of a thread, by name, also those that were not made to the end. */
  listByThread({ threadId }: Pick<ThreadWorktreeModel, 'threadId'>): ThreadWorktreeModel[] {
    return this.#db.select().from(threadWorktree).where(eq(threadWorktree.threadId, threadId)).orderBy(asc(threadWorktree.name)).all();
  }

  /** The threads that have any, those that are gone too. */
  listThreadIds(): string[] {
    const rows = this.#db.selectDistinct({ threadId: threadWorktree.threadId }).from(threadWorktree).all();
    return rows.map(({ threadId }) => threadId);
  }

  create(input: CreateThreadWorktreeInput): ThreadWorktreeModel {
    return this.#db.insert(threadWorktree).values(input).returning().get();
  }

  markReady({ id }: IdInput): void {
    this.#db.update(threadWorktree).set({ isReady: true }).where(eq(threadWorktree.id, id)).run();
  }

  delete({ id }: IdInput): void {
    this.#db.delete(threadWorktree).where(eq(threadWorktree.id, id)).run();
  }
}
