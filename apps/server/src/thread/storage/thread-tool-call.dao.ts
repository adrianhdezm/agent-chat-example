import { and, asc, desc, eq } from 'drizzle-orm';

import type { DbClient } from '../../platform/database/client.ts';
import type { CreateThreadToolCallInput, ThreadToolCallModel } from './thread-tool-call.model.ts';
import { threadToolCall } from './thread-tool-call.schema.ts';
import { takeSeq } from './thread.dao.ts';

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
  listByThread({ threadId }: { readonly threadId: string }): ThreadToolCallModel[] {
    return this.#db.select().from(threadToolCall).where(eq(threadToolCall.threadId, threadId)).orderBy(asc(threadToolCall.seq)).all();
  }

  /** Adds a call that has started, after what is kept of the thread. */
  create(input: CreateThreadToolCallInput): ThreadToolCallModel {
    return this.#db.transaction((tx) => {
      const { threadId } = input;
      const seq = takeSeq(tx, threadId);
      return tx
        .insert(threadToolCall)
        .values({ ...input, seq })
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
      .orderBy(desc(threadToolCall.seq))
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
