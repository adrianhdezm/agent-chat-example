import { asc, desc, eq, sql } from 'drizzle-orm';

import type { DbClient } from '../db/client.ts';
import {
  type CreateEnvironmentInput,
  type EnvironmentRow,
  type UpdateEnvironmentInput,
  environment
} from '../db/schemas/environment.schema.ts';
import type { Dao, IdInput } from '../models/dao.model.ts';
import { NotFoundError } from '../models/error.model.ts';

export class EnvironmentDao implements Dao<EnvironmentRow, CreateEnvironmentInput, UpdateEnvironmentInput> {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  get({ id }: IdInput): EnvironmentRow | null {
    return this.#db.select().from(environment).where(eq(environment.id, id)).get() ?? null;
  }

  /** The environment with that name, in any case: no two share one. */
  getByName({ name }: { readonly name: string }): EnvironmentRow | null {
    return (
      this.#db
        .select()
        .from(environment)
        .where(sql`lower(${environment.name}) = lower(${name})`)
        .get() ?? null
    );
  }

  /** Every environment, the default one first, then by name. */
  listAll(): EnvironmentRow[] {
    return this.#db
      .select()
      .from(environment)
      .orderBy(desc(environment.isBuiltIn), asc(sql`lower(${environment.name})`))
      .all();
  }

  create(input: CreateEnvironmentInput): EnvironmentRow {
    return this.#db.insert(environment).values(input).returning().get();
  }

  update({ id, ...changes }: UpdateEnvironmentInput): EnvironmentRow {
    const [row] = this.#db
      .update(environment)
      .set({ ...changes, updatedAt: new Date() })
      .where(eq(environment.id, id))
      .returning()
      .all();
    if (!row) {
      throw new NotFoundError('Environment', id);
    }
    return row;
  }

  delete({ id }: IdInput): void {
    const { changes } = this.#db.delete(environment).where(eq(environment.id, id)).run();
    if (changes === 0) {
      throw new NotFoundError('Environment', id);
    }
  }
}
