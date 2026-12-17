import { and, asc, count, desc, eq, inArray, isNotNull } from 'drizzle-orm';

import type { DbClient } from '../db/client.ts';
import { threadSession } from '../db/schemas/thread-session.schema.ts';
import {
  type CreateThreadInput,
  type ThreadAgentInput,
  type ThreadOfAgentInput,
  type ThreadRow,
  type UpdateThreadInput,
  thread
} from '../db/schemas/thread.schema.ts';
import type { Dao, IdInput } from '../models/dao.model.ts';
import { NotFoundError } from '../models/error.model.ts';

export class ThreadDao implements Dao<ThreadRow, CreateThreadInput, UpdateThreadInput> {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  get({ id }: IdInput): ThreadRow | null {
    return this.#db.select().from(thread).where(eq(thread.id, id)).get() ?? null;
  }

  /** Every thread, the most recently active first. */
  listAll(): ThreadRow[] {
    return this.#db.select().from(thread).orderBy(desc(thread.updatedAt), asc(thread.id)).all();
  }

  /** The threads whose agent was on a turn when the server stopped. */
  listWithActiveTurn(): ThreadRow[] {
    return this.#db.select().from(thread).where(isNotNull(thread.activeTurnStartedAt)).orderBy(asc(thread.id)).all();
  }

  /** How many threads share a working copy. */
  countInWorkingCopy({ workingCopyId }: { readonly workingCopyId: string }): number {
    return this.#db.select({ count: count() }).from(thread).where(eq(thread.workingCopyId, workingCopyId)).get()?.count ?? 0;
  }

  create(input: CreateThreadInput): ThreadRow {
    return this.#db.insert(thread).values(input).returning().get();
  }

  update({ id, ...changes }: UpdateThreadInput): ThreadRow {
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

  /** Gives the threads of an environment its new name. Says how many there are. */
  renameEnvironment({ environmentId, name }: { readonly environmentId: string; readonly name: string }): number {
    return this.#db.update(thread).set({ environmentName: name }).where(eq(thread.environmentId, environmentId)).run().changes;
  }

  /** Deletes the thread with its messages and turns. */
  delete({ id }: IdInput): void {
    const { changes } = this.#db.delete(thread).where(eq(thread.id, id)).run();
    if (changes === 0) {
      throw new NotFoundError('Thread', id);
    }
  }
}
