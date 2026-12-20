import { asc, desc, eq, sql } from 'drizzle-orm';

import type { DbClient } from '../db/client.ts';
import { threadMessage } from '../db/schemas/thread-message.schema.ts';
import { type CreateThreadTurnInput, type ThreadTurnRow, threadTurn } from '../db/schemas/thread-turn.schema.ts';
import { thread } from '../db/schemas/thread.schema.ts';
import { NotFoundError } from '../models/not-found-error.model.ts';

export class ThreadTurnDao {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  /** The thread's turns, in the order they ended. */
  listByThread({ threadId }: { readonly threadId: string }): ThreadTurnRow[] {
    return this.#db.select().from(threadTurn).where(eq(threadTurn.threadId, threadId)).orderBy(asc(threadTurn.position)).all();
  }

  /**
   * Adds a turn that has ended, after the thread's last message, which says where among them it belongs. Its tokens are added to
   * the thread's, and the thread's turn is no longer under way.
   */
  create(input: CreateThreadTurnInput): ThreadTurnRow {
    return this.#db.transaction((tx) => {
      const { threadId } = input;
      if (!tx.select({ id: thread.id }).from(thread).where(eq(thread.id, threadId)).get()) {
        throw new NotFoundError('Thread', threadId);
      }
      const lastMessage = tx
        .select({ id: threadMessage.id })
        .from(threadMessage)
        .where(eq(threadMessage.threadId, threadId))
        .orderBy(desc(threadMessage.position))
        .limit(1)
        .get();
      const { position } = tx
        .select({ position: sql<number>`coalesce(max(${threadTurn.position}) + 1, 0)` })
        .from(threadTurn)
        .where(eq(threadTurn.threadId, threadId))
        .get() ?? { position: 0 };
      const row = tx
        .insert(threadTurn)
        .values({ ...input, position, lastMessageId: lastMessage?.id ?? null })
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
