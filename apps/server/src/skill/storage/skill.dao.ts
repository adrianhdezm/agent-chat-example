import { asc, eq, sql } from 'drizzle-orm';

import type { DbClient } from '../../platform/database/client.ts';
import type { Dao, IdInput } from '../../platform/database/dao.interface.ts';
import { NotFoundError } from '../../platform/errors/not-found.error.ts';
import { skillVersion } from './skill-version.schema.ts';
import { type CreateSkillInput, type SkillModel, type UpdateSkillInput, skill } from './skill.schema.ts';

type Transaction = Parameters<Parameters<DbClient['transaction']>[0]>[0];

export class SkillDao implements Dao<SkillModel, CreateSkillInput, UpdateSkillInput> {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  /**
   * Takes the number of the skill's next version, in the transaction that keeps it, and says the skill changed then.
   * `SkillVersionDao` calls it. Throws `NotFoundError` when there is no such skill.
   */
  static takeVersion(tx: Transaction, skillId: string): number {
    // Drizzle types `get()` here as always finding a row; the first of `all()` is typed as it is.
    const [row] = tx
      .update(skill)
      .set({ version: sql`${skill.version} + 1`, updatedAt: new Date() })
      .where(eq(skill.id, skillId))
      .returning({ version: skill.version })
      .all();
    if (!row) {
      throw new NotFoundError('Skill', skillId);
    }
    return row.version;
  }

  get({ id }: IdInput): SkillModel | null {
    return this.#db.select().from(skill).where(eq(skill.id, id)).get() ?? null;
  }

  /** The skill with that name: no two share one. */
  getByName({ name }: { readonly name: string }): SkillModel | null {
    return this.#db.select().from(skill).where(eq(skill.name, name)).get() ?? null;
  }

  /** Every skill, by name. */
  listAll(): SkillModel[] {
    return this.#db.select().from(skill).orderBy(asc(skill.name)).all();
  }

  /** Adds a skill with its first version, both or neither. */
  create({ name, isUserInvocable, ...said }: CreateSkillInput): SkillModel {
    return this.#db.transaction((tx) => {
      const created = tx.insert(skill).values({ name, isUserInvocable, version: 1 }).returning().get();
      tx.insert(skillVersion)
        .values({ ...said, skillId: created.id, version: created.version })
        .run();
      return created;
    });
  }

  update({ id, ...changes }: UpdateSkillInput): SkillModel {
    const [row] = this.#db
      .update(skill)
      .set({ ...changes, updatedAt: new Date() })
      .where(eq(skill.id, id))
      .returning()
      .all();
    if (!row) {
      throw new NotFoundError('Skill', id);
    }
    return row;
  }

  /** Deletes the skill, and its versions with it. */
  delete({ id }: IdInput): void {
    const { changes } = this.#db.delete(skill).where(eq(skill.id, id)).run();
    if (changes === 0) {
      throw new NotFoundError('Skill', id);
    }
  }
}
