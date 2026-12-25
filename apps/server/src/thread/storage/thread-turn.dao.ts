import { asc, eq, sql } from 'drizzle-orm';

import type { DbClient } from '../../platform/database/client.ts';
import { type CreateThreadTurnInput, type ThreadTurnModel, threadTurn } from './thread-turn.schema.ts';
import { ThreadDao } from './thread.dao.ts';
import { thread } from './thread.schema.ts';

export class ThreadTurnDao {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  /** The thread's turns, in the order they ended. */
  listByThread({ threadId }: { readonly threadId: string }): ThreadTurnModel[] {
    return this.#db.select().from(threadTurn).where(eq(threadTurn.threadId, threadId)).orderBy(asc(threadTurn.seq)).all();
  }

  /** Adds a turn that has ended, after what is kept of the thread. Its tokens are added to the thread's, and its turn is no longer under way. */
  create(input: CreateThreadTurnInput): ThreadTurnModel {
    return this.#db.transaction((tx) => {
      const { threadId } = input;
      const seq = ThreadDao.takeSeq(tx, threadId);
      const row = tx
        .insert(threadTurn)
        .values({ ...input, seq })
        .returning()
        .get();
      tx.update(thread)
        .set({
          inputTokens: sql`${thread.inputTokens} + ${input.inputTokens}`,
          cachedInputTokens: sql`${thread.cachedInputTokens} + ${input.cachedInputTokens}`,
          cacheWriteInputTokens: sql`${thread.cacheWriteInputTokens} + ${input.cacheWriteInputTokens}`,
          outputTokens: sql`${thread.outputTokens} + ${input.outputTokens}`,
          activeTurnStartedAt: null
        })
        .where(eq(thread.id, threadId))
        .run();
      return row;
    });
  }
}
