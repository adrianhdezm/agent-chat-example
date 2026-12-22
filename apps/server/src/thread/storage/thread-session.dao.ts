import { eq } from 'drizzle-orm';

import type { DbClient } from '../../platform/database/client.ts';
import type { SaveThreadSessionInput, ThreadSessionModel } from './thread-session.model.ts';
import { threadSession } from './thread-session.schema.ts';

/** The harness session each thread can continue, at most one; it goes with its thread. */
export class ThreadSessionDao {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  get({ threadId }: { readonly threadId: string }): ThreadSessionModel | null {
    return this.#db.select().from(threadSession).where(eq(threadSession.threadId, threadId)).get() ?? null;
  }

  /** Keeps the thread's session, in place of the one before. */
  save(input: SaveThreadSessionInput): ThreadSessionModel {
    const changes = { harness: input.harness, resumeState: input.resumeState, updatedAt: new Date() };
    return this.#db
      .insert(threadSession)
      .values({ ...input, updatedAt: changes.updatedAt })
      .onConflictDoUpdate({ target: threadSession.threadId, set: changes })
      .returning()
      .get();
  }

  /** Forgets the thread's session, if it has one. */
  delete({ threadId }: { readonly threadId: string }): void {
    this.#db.delete(threadSession).where(eq(threadSession.threadId, threadId)).run();
  }
}
