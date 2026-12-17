import { and, desc, eq } from 'drizzle-orm';

import type { DbClient } from '../db/client.ts';
import {
  type CreateWorkingCopyInput,
  type UpdateWorkingCopyInput,
  type WorkingCopyRow,
  workingCopy
} from '../db/schemas/working-copy.schema.ts';
import type { Dao, IdInput } from '../models/dao.model.ts';
import { NotFoundError } from '../models/error.model.ts';

export class WorkingCopyDao implements Dao<WorkingCopyRow, CreateWorkingCopyInput, UpdateWorkingCopyInput> {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  get({ id }: IdInput): WorkingCopyRow | null {
    return this.#db.select().from(workingCopy).where(eq(workingCopy.id, id)).get() ?? null;
  }

  /** The newest of an environment on this branch. */
  getByBranch({ environmentId, branch }: { readonly environmentId: string; readonly branch: string }): WorkingCopyRow | null {
    const isIt = and(eq(workingCopy.environmentId, environmentId), eq(workingCopy.branch, branch));
    return this.#db.select().from(workingCopy).where(isIt).orderBy(desc(workingCopy.createdAt)).get() ?? null;
  }

  create(input: CreateWorkingCopyInput): WorkingCopyRow {
    return this.#db.insert(workingCopy).values(input).returning().get();
  }

  update({ id, ...changes }: UpdateWorkingCopyInput): WorkingCopyRow {
    const [row] = this.#db.update(workingCopy).set(changes).where(eq(workingCopy.id, id)).returning().all();
    if (!row) {
      throw new NotFoundError('Working copy', id);
    }
    return row;
  }

  delete({ id }: IdInput): void {
    const { changes } = this.#db.delete(workingCopy).where(eq(workingCopy.id, id)).run();
    if (changes === 0) {
      throw new NotFoundError('Working copy', id);
    }
  }
}
