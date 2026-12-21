import { asc, eq, sql } from 'drizzle-orm';

import type { DbClient } from '../db/client.ts';
import { type CreateThreadTurnInput, type ThreadTurnRow, threadTurn } from '../db/schemas/thread-turn.schema.ts';
import { thread } from '../db/schemas/thread.schema.ts';
import { takeSeq } from './thread.dao.ts';

export class ThreadTurnDao {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  /** The thread's turns, in the order they ended. */
  listByThread({ threadId }: { readonly threadId: string }): ThreadTurnRow[] {
    return this.#db.select().from(threadTurn).where(eq(threadTurn.threadId, threadId)).orderBy(asc(threadTurn.seq)).all();
  }

  /** Adds a turn that has ended, after what is kept of the thread. Its tokens are added to the thread's, and its turn is no longer under way. */
  create(input: CreateThreadTurnInput): ThreadTurnRow {
    return this.#db.transaction((tx) => {
      const { threadId } = input;
      const seq = takeSeq(tx, threadId);
      const row = tx
        .insert(threadTurn)
        .values({ ...input, seq })
        .returning()
        .get();
      tx.update(thread)
        .set({
          inputTokens: sql`${thread.inputTokens} + ${input.inputTokens}`,
          cachedInputTokens: sql`${thread.cachedInputTokens} + ${input.cachedInputTokens}`,
          outputTokens: sql`${thread.outputTokens} + ${input.outputTokens}`,
          activeTurnStartedAt: null
        })
        .where(eq(thread.id, threadId))
        .run();
      return row;
    });
  }
}
