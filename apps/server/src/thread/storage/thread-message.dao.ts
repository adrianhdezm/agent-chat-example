import { asc, eq } from 'drizzle-orm';

import type { DbClient } from '../../platform/database/client.ts';
import type { CreateThreadMessageInput, ThreadMessageModel } from './thread-message.model.ts';
import { threadMessage } from './thread-message.schema.ts';
import { takeSeq } from './thread.dao.ts';
import { thread } from './thread.schema.ts';

export class ThreadMessageDao {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  /** The thread's messages, in the order they were said. */
  listByThread({ threadId }: { readonly threadId: string }): ThreadMessageModel[] {
    return this.#db.select().from(threadMessage).where(eq(threadMessage.threadId, threadId)).orderBy(asc(threadMessage.seq)).all();
  }

  /** Whether anything has been said in the thread. */
  hasAny({ threadId }: { readonly threadId: string }): boolean {
    return (
      this.#db.select({ id: threadMessage.id }).from(threadMessage).where(eq(threadMessage.threadId, threadId)).limit(1).get() !== undefined
    );
  }

  /** Adds a message after what is kept of the thread, and makes it the thread's last activity. */
  create(input: CreateThreadMessageInput): ThreadMessageModel {
    return this.#db.transaction((tx) => {
      const { threadId } = input;
      const seq = takeSeq(tx, threadId);
      const row = tx
        .insert(threadMessage)
        .values({ ...input, seq })
        .returning()
        .get();
      tx.update(thread).set({ updatedAt: row.createdAt }).where(eq(thread.id, threadId)).run();
      return row;
    });
  }
}
