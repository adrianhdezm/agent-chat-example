import { and, asc, eq, inArray, isNotNull, notInArray } from 'drizzle-orm';

import type { DbClient } from '../../platform/database/client.ts';
import type { IdInput } from '../../platform/database/dao.interface.ts';
import { type CreateThreadFileInput, type ThreadFileModel, threadFile } from './thread-file.schema.ts';
import { threadMessage } from './thread-message.schema.ts';

export class ThreadFileDao {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  /** The files of a thread, those of one message in the order they were given with it. */
  listByThread({ threadId }: Pick<ThreadFileModel, 'threadId'>): ThreadFileModel[] {
    return this.#db.select().from(threadFile).where(eq(threadFile.threadId, threadId)).orderBy(asc(threadFile.position)).all();
  }

  get({ id, threadId }: Pick<ThreadFileModel, 'id' | 'threadId'>): ThreadFileModel | null {
    return (
      this.#db
        .select()
        .from(threadFile)
        .where(and(eq(threadFile.id, id), eq(threadFile.threadId, threadId)))
        .get() ?? null
    );
  }

  create(input: CreateThreadFileInput): ThreadFileModel {
    return this.#db.insert(threadFile).values(input).returning().get();
  }

  /** Has the files go with a `send`, in the order they are named. */
  attach({ ids, commandId }: { readonly ids: readonly string[]; readonly commandId: string }): void {
    this.#db.transaction((tx) => {
      for (const [position, id] of ids.entries()) {
        tx.update(threadFile).set({ commandId, position }).where(eq(threadFile.id, id)).run();
      }
    });
  }

  /** Has the files go with no `send` any more. */
  detach({ ids }: { readonly ids: readonly string[] }): void {
    this.#db
      .update(threadFile)
      .set({ commandId: null })
      .where(inArray(threadFile.id, [...ids]))
      .run();
  }

  /** Does so for the files of each `send` that no message was saved of. */
  detachUnsaid(): void {
    const said = this.#db.select({ commandId: threadMessage.commandId }).from(threadMessage).where(isNotNull(threadMessage.commandId));
    this.#db.update(threadFile).set({ commandId: null }).where(notInArray(threadFile.commandId, said)).run();
  }

  delete({ id }: IdInput): void {
    this.#db.delete(threadFile).where(eq(threadFile.id, id)).run();
  }
}
