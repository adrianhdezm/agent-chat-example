import { asc, eq, sql } from 'drizzle-orm';

import type { DbClient } from '../db/client.ts';
import { type CreateThreadMessageInput, type ThreadMessageRow, threadMessage } from '../db/schemas/thread-message.schema.ts';
import { thread } from '../db/schemas/thread.schema.ts';
import { NotFoundError } from '../models/not-found-error.model.ts';

export class ThreadMessageDao {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  /** The thread's messages, in the order they were said. */
  listByThread({ threadId }: { readonly threadId: string }): ThreadMessageRow[] {
    return this.#db.select().from(threadMessage).where(eq(threadMessage.threadId, threadId)).orderBy(asc(threadMessage.position)).all();
  }

  /** Whether anything has been said in the thread. */
  hasAny({ threadId }: { readonly threadId: string }): boolean {
    return (
      this.#db.select({ id: threadMessage.id }).from(threadMessage).where(eq(threadMessage.threadId, threadId)).limit(1).get() !== undefined
    );
  }

  /** Adds a message after the thread's others, and makes it the thread's last activity. */
  create(input: CreateThreadMessageInput): ThreadMessageRow {
    return this.#db.transaction((tx) => {
      const { threadId } = input;
      if (!tx.select({ id: thread.id }).from(thread).where(eq(thread.id, threadId)).get()) {
        throw new NotFoundError('Thread', threadId);
      }
      const { position } = tx
        .select({ position: sql<number>`coalesce(max(${threadMessage.position}) + 1, 0)` })
        .from(threadMessage)
        .where(eq(threadMessage.threadId, threadId))
        .get() ?? { position: 0 };
      const row = tx
        .insert(threadMessage)
        .values({ ...input, position })
        .returning()
        .get();
      tx.update(thread).set({ updatedAt: row.createdAt }).where(eq(thread.id, threadId)).run();
      return row;
    });
  }
}
