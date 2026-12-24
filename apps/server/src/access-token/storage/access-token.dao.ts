import { asc, eq } from 'drizzle-orm';

import type { DbClient } from '../../platform/database/client.ts';
import type { Dao, IdInput } from '../../platform/database/dao.interface.ts';
import { NotFoundError } from '../../platform/errors/not-found.error.ts';
import { type AccessTokenModel, type CreateAccessTokenInput, type UpdateAccessTokenInput, accessToken } from './access-token.schema.ts';

export class AccessTokenDao implements Dao<AccessTokenModel, CreateAccessTokenInput, UpdateAccessTokenInput> {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  get({ id }: IdInput): AccessTokenModel | null {
    return this.#db.select().from(accessToken).where(eq(accessToken.id, id)).get() ?? null;
  }

  /** The token with that name: no two share one. */
  getByName({ name }: { readonly name: string }): AccessTokenModel | null {
    return this.#db.select().from(accessToken).where(eq(accessToken.name, name)).get() ?? null;
  }

  /** Every token, by name. */
  listAll(): AccessTokenModel[] {
    return this.#db.select().from(accessToken).orderBy(asc(accessToken.name)).all();
  }

  create(input: CreateAccessTokenInput): AccessTokenModel {
    return this.#db.insert(accessToken).values(input).returning().get();
  }

  update({ id, ...changes }: UpdateAccessTokenInput): AccessTokenModel {
    const [row] = this.#db
      .update(accessToken)
      .set({ ...changes, updatedAt: new Date() })
      .where(eq(accessToken.id, id))
      .returning()
      .all();
    if (!row) {
      throw new NotFoundError('Token', id);
    }
    return row;
  }

  /** Deletes the token. What must happen first is `AccessTokenService`'s to see to. */
  delete({ id }: IdInput): void {
    const { changes } = this.#db.delete(accessToken).where(eq(accessToken.id, id)).run();
    if (changes === 0) {
      throw new NotFoundError('Token', id);
    }
  }
}
