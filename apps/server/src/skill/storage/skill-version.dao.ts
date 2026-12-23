import { and, desc, eq } from 'drizzle-orm';

import type { DbClient } from '../../platform/database/client.ts';
import { type CreateSkillVersionInput, type SkillVersionModel, skillVersion } from './skill-version.schema.ts';
import { SkillDao } from './skill.dao.ts';
import { skill } from './skill.schema.ts';

export class SkillVersionDao {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  /** The skill's versions, the latest first. */
  listBySkill({ skillId }: { readonly skillId: string }): SkillVersionModel[] {
    return this.#db.select().from(skillVersion).where(eq(skillVersion.skillId, skillId)).orderBy(desc(skillVersion.version)).all();
  }

  /** The latest version of every skill. */
  listLatest(): SkillVersionModel[] {
    return this.#db
      .select({ version: skillVersion })
      .from(skillVersion)
      .innerJoin(skill, and(eq(skill.id, skillVersion.skillId), eq(skill.version, skillVersion.version)))
      .all()
      .map(({ version }) => version);
  }

  /** The skill's latest version; none when there is no such skill. */
  getLatest({ skillId }: { readonly skillId: string }): SkillVersionModel | null {
    const [latest] = this.#db
      .select()
      .from(skillVersion)
      .where(eq(skillVersion.skillId, skillId))
      .orderBy(desc(skillVersion.version))
      .limit(1)
      .all();
    return latest ?? null;
  }

  /** Adds a version after the skill's latest, which it is from then on. Throws `NotFoundError` when there is no such skill. */
  create(input: CreateSkillVersionInput): SkillVersionModel {
    return this.#db.transaction((tx) => {
      const version = SkillDao.takeVersion(tx, input.skillId);
      return tx
        .insert(skillVersion)
        .values({ ...input, version })
        .returning()
        .get();
    });
  }
}
