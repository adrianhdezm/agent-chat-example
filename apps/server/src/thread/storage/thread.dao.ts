import { and, asc, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';

import type { DbClient } from '../../platform/database/client.ts';
import type { Dao, IdInput } from '../../platform/database/dao.interface.ts';
import { NotFoundError } from '../../platform/errors/not-found.error.ts';
import { threadSession } from './thread-session.schema.ts';
import {
  type CreateThreadInput,
  type ThreadAgentInput,
  type ThreadModel,
  type ThreadOfAgentInput,
  type UpdateThreadInput,
  thread
} from './thread.schema.ts';

type Transaction = Parameters<Parameters<DbClient['transaction']>[0]>[0];

export class ThreadDao implements Dao<ThreadModel, CreateThreadInput, UpdateThreadInput> {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  /**
   * Takes the next place among what is kept of the thread, in the transaction that keeps it, so that messages, turns and tool calls
   * share one order. The DAOs of those call it. Throws `NotFoundError` when there is no such thread.
   */
  static takeSeq(tx: Transaction, threadId: string): number {
    // Drizzle types `get()` here as always finding a row; the first of `all()` is typed as it is.
    const [row] = tx
      .update(thread)
      .set({ lastSeq: sql`${thread.lastSeq} + 1` })
      .where(eq(thread.id, threadId))
      .returning({ seq: thread.lastSeq })
      .all();
    if (!row) {
      throw new NotFoundError('Thread', threadId);
    }
    return row.seq;
  }

  get({ id }: IdInput): ThreadModel | null {
    return this.#db.select().from(thread).where(eq(thread.id, id)).get() ?? null;
  }

  /** Every thread, the most recently active first. */
  listAll(): ThreadModel[] {
    return this.#db.select().from(thread).orderBy(desc(thread.updatedAt), asc(thread.id)).all();
  }

  /** The threads whose agent was on a turn when the server stopped. */
  listWithActiveTurn(): ThreadModel[] {
    return this.#db.select().from(thread).where(isNotNull(thread.activeTurnStartedAt)).orderBy(asc(thread.id)).all();
  }

  create(input: CreateThreadInput): ThreadModel {
    return this.#db.insert(thread).values(input).returning().get();
  }

  update({ id, ...changes }: UpdateThreadInput): ThreadModel {
    // Drizzle types `get()` here as always finding a row; the first of `all()` is typed as it is.
    const [row] = this.#db.update(thread).set(changes).where(eq(thread.id, id)).returning().all();
    if (!row) {
      throw new NotFoundError('Thread', id);
    }
    return row;
  }

  /**
   * Puts the threads that run an agent on one harness with another agent of it, and forgets their sessions, which hold what the agent
   * before was told. Says which threads they were.
   */
  replaceAgent({ agentId, harness }: ThreadOfAgentInput, next: ThreadAgentInput): string[] {
    return this.#db.transaction((tx) => {
      const ids = tx
        .update(thread)
        .set(next)
        .where(and(eq(thread.agentId, agentId), eq(thread.harness, harness)))
        .returning({ id: thread.id })
        .all()
        .map(({ id }) => id);
      tx.delete(threadSession).where(inArray(threadSession.threadId, ids)).run();
      return ids;
    });
  }

  /** Deletes the thread with its messages and turns. */
  delete({ id }: IdInput): void {
    const { changes } = this.#db.delete(thread).where(eq(thread.id, id)).run();
    if (changes === 0) {
      throw new NotFoundError('Thread', id);
    }
  }
}
