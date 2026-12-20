import { and, asc, count, desc, eq, sql } from 'drizzle-orm';

import type { DbClient } from '../db/client.ts';
import { threadMessage } from '../db/schemas/thread-message.schema.ts';
import { type CreateThreadToolCallInput, type ThreadToolCallRow, threadToolCall } from '../db/schemas/thread-tool-call.schema.ts';
import { threadTurn } from '../db/schemas/thread-turn.schema.ts';
import { thread } from '../db/schemas/thread.schema.ts';
import { NotFoundError } from '../models/not-found-error.model.ts';

export interface FinishThreadToolCallInput {
  readonly threadId: string;
  readonly toolUseId: string;
  readonly isError: boolean;
}

export class ThreadToolCallDao {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  /** The thread's tool calls, in the order they started. */
  listByThread({ threadId }: { readonly threadId: string }): ThreadToolCallRow[] {
    return this.#db.select().from(threadToolCall).where(eq(threadToolCall.threadId, threadId)).orderBy(asc(threadToolCall.position)).all();
  }

  /** Adds a call that has started, after the thread's last message and the turns that have ended, which say where it belongs. */
  create(input: CreateThreadToolCallInput): ThreadToolCallRow {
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
      const { turnsBefore } = tx.select({ turnsBefore: count() }).from(threadTurn).where(eq(threadTurn.threadId, threadId)).get() ?? {
        turnsBefore: 0
      };
      const { position } = tx
        .select({ position: sql<number>`coalesce(max(${threadToolCall.position}) + 1, 0)` })
        .from(threadToolCall)
        .where(eq(threadToolCall.threadId, threadId))
        .get() ?? { position: 0 };
      return tx
        .insert(threadToolCall)
        .values({ ...input, position, turnsBefore, lastMessageId: lastMessage?.id ?? null })
        .returning()
        .get();
    });
  }

  /** Says how a call ended: the last with that id, as Codex uses its ids again in each turn. One there is not stays so. */
  finish({ threadId, toolUseId, isError }: FinishThreadToolCallInput): void {
    const last = this.#db
      .select({ id: threadToolCall.id })
      .from(threadToolCall)
      .where(and(eq(threadToolCall.threadId, threadId), eq(threadToolCall.toolUseId, toolUseId)))
      .orderBy(desc(threadToolCall.position))
      .limit(1)
      .get();
    if (last) {
      this.#db
        .update(threadToolCall)
        .set({ status: isError ? 'failed' : 'done' })
        .where(eq(threadToolCall.id, last.id))
        .run();
    }
  }
}
