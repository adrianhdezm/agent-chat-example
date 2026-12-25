import { and, asc, desc, eq, gte, inArray, isNotNull, sql } from 'drizzle-orm';

import type { DbClient } from '../../platform/database/client.ts';
import type { Dao, IdInput } from '../../platform/database/dao.interface.ts';
import { NotFoundError } from '../../platform/errors/not-found.error.ts';
import { threadMessage } from './thread-message.schema.ts';
import { threadSession } from './thread-session.schema.ts';
import { threadToolCall } from './thread-tool-call.schema.ts';
import { threadTurn } from './thread-turn.schema.ts';
import {
  type CreateThreadInput,
  type RewindThreadInput,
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
   * before was told, with what their messages keep of them. Says which threads they were.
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
      tx.update(threadMessage).set({ sessionBefore: null }).where(inArray(threadMessage.threadId, ids)).run();
      return ids;
    });
  }

  /**
   * Takes everything kept of the thread from `seq` on out of it, and the tokens of those turns from its own. Its session is to go
   * back to `sessionBefore`, what continued it then; with none, the session is forgotten, with what the messages keep of it.
   */
  rewind({ id, seq, sessionBefore }: RewindThreadInput): void {
    this.#db.transaction((tx) => {
      const turns = tx
        .delete(threadTurn)
        .where(and(eq(threadTurn.threadId, id), gte(threadTurn.seq, seq)))
        .returning()
        .all();
      tx.delete(threadMessage)
        .where(and(eq(threadMessage.threadId, id), gte(threadMessage.seq, seq)))
        .run();
      tx.delete(threadToolCall)
        .where(and(eq(threadToolCall.threadId, id), gte(threadToolCall.seq, seq)))
        .run();
      const taken = (tokens: 'inputTokens' | 'cachedInputTokens' | 'cacheWriteInputTokens' | 'outputTokens'): number =>
        turns.reduce((sum, turn) => sum + turn[tokens], 0);
      tx.update(thread)
        .set({
          inputTokens: sql`${thread.inputTokens} - ${taken('inputTokens')}`,
          cachedInputTokens: sql`${thread.cachedInputTokens} - ${taken('cachedInputTokens')}`,
          cacheWriteInputTokens: sql`${thread.cacheWriteInputTokens} - ${taken('cacheWriteInputTokens')}`,
          outputTokens: sql`${thread.outputTokens} - ${taken('outputTokens')}`
        })
        .where(eq(thread.id, id))
        .run();
      if (sessionBefore === null) {
        tx.delete(threadSession).where(eq(threadSession.threadId, id)).run();
        tx.update(threadMessage).set({ sessionBefore: null }).where(eq(threadMessage.threadId, id)).run();
      } else {
        tx.update(threadSession).set({ rewindTo: sessionBefore }).where(eq(threadSession.threadId, id)).run();
      }
    });
  }

  /** Deletes the threads of a project with all that is kept of them. Says which threads they were. */
  deleteByProject({ projectId }: { readonly projectId: string }): string[] {
    const deleted = this.#db.delete(thread).where(eq(thread.projectId, projectId)).returning({ id: thread.id }).all();
    return deleted.map(({ id }) => id);
  }

  /** Deletes the thread with its messages and turns. */
  delete({ id }: IdInput): void {
    const { changes } = this.#db.delete(thread).where(eq(thread.id, id)).run();
    if (changes === 0) {
      throw new NotFoundError('Thread', id);
    }
  }
}
