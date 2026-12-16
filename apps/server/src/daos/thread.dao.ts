import { asc, desc, eq, isNotNull } from 'drizzle-orm';

import type { DbClient } from '../db/client.ts';
import { type CreateThreadInput, type ThreadRow, type UpdateThreadInput, thread } from '../db/schemas/thread.schema.ts';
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

  /** Deletes the thread with its messages and turns. */
  delete({ id }: IdInput): void {
    const { changes } = this.#db.delete(thread).where(eq(thread.id, id)).run();
    if (changes === 0) {
      throw new NotFoundError('Thread', id);
    }
  }
}
