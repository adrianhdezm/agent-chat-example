import { MAX_SKILL_LENGTH, type NewSkill, type Skill, type SkillChanges, type SkillVersion, skillLength } from '@cortex/protocol';

import type { DbClient } from '../platform/database/client.ts';
import { ConflictError } from '../platform/errors/conflict.error.ts';
import { NotFoundError } from '../platform/errors/not-found.error.ts';
import { Emitter } from '../platform/lib/emitter.ts';
import { SkillVersionDao } from './storage/skill-version.dao.ts';
import type { SkillVersionModel } from './storage/skill-version.schema.ts';
import { SkillDao } from './storage/skill.dao.ts';
import { toSkill, toSkillVersion } from './storage/skill.mapper.ts';
import type { SkillModel } from './storage/skill.schema.ts';

/** What the server connects the skills to. */
export interface SkillHooks {
  /** Called with the skill's id before it is deleted, while it is still there. If it throws, the skill stays. */
  readonly beforeDelete: (skillId: string) => void;
}

/**
 * The skills there are, and every version of each: the only way to read or change one. A skill says what its latest version says,
 * and a change to that is a new version, so that what it said before stays. It tells who shows them of each change, and knows
 * nothing of who has one.
 */
export class SkillService {
  readonly #skillDao: SkillDao;
  readonly #skillVersionDao: SkillVersionDao;
  readonly #beforeDelete: SkillHooks['beforeDelete'];
  readonly #changes = new Emitter();

  constructor(db: DbClient, { beforeDelete }: SkillHooks) {
    this.#skillDao = new SkillDao(db);
    this.#skillVersionDao = new SkillVersionDao(db);
    this.#beforeDelete = beforeDelete;
  }

  /** Calls the listener when a skill is created, changed or deleted. */
  onSkillsChange(listener: () => void): void {
    this.#changes.on(listener);
  }

  /** Every skill, by name. */
  list(): Skill[] {
    const versions = this.#skillVersionDao.listLatest();
    const latestOf = new Map(versions.map((version) => [version.skillId, version]));
    return this.#skillDao.listAll().flatMap((skill) => {
      const latest = latestOf.get(skill.id);
      return latest ? [toSkill(skill, latest)] : [];
    });
  }

  /** The skill with that id, or `null` when there is none. */
  find(id: string): Skill | null {
    const skill = this.#skillDao.get({ id });
    const latest = this.#skillVersionDao.getLatest({ skillId: id });
    return skill && latest ? toSkill(skill, latest) : null;
  }

  /** The skill's versions, the latest first. Throws `NotFoundError` when there is no such skill. */
  versions(id: string): SkillVersion[] {
    this.#require(id);
    return this.#skillVersionDao.listBySkill({ skillId: id }).map(toSkillVersion);
  }

  /** Throws `ConflictError` when another skill has its name. */
  create(input: NewSkill): Skill {
    this.#requireFreeName(input.name);
    const { id } = this.#skillDao.create(input);
    this.#changes.emit();
    return this.#saved(id);
  }

  /**
   * Changes the skill's name and whether a message can call it, and adds a version when what it says changes: one that says the same
   * as the latest adds none. Throws `NotFoundError` when there is no such skill, and `ConflictError` for a name another has or for
   * more text than a skill may have.
   */
  update(id: string, { name, isUserInvocable, ...said }: SkillChanges): Skill {
    const { skill, latest } = this.#require(id);
    const next = {
      description: said.description ?? latest.description,
      instructions: said.instructions ?? latest.instructions,
      files: said.files ?? latest.files
    };
    const own = this.#ownChanges(skill, { name, isUserInvocable });
    const saysOther =
      next.description !== latest.description ||
      next.instructions !== latest.instructions ||
      JSON.stringify(next.files) !== JSON.stringify(latest.files);
    // Everything that can refuse comes before anything is changed.
    if (own.name !== undefined) {
      this.#requireFreeName(own.name);
    }
    if (skillLength(next) > MAX_SKILL_LENGTH) {
      const limit = MAX_SKILL_LENGTH.toLocaleString('en');
      throw new ConflictError(`The instructions and the files of a skill may have ${limit} characters together`);
    }
    const isChanged = Object.keys(own).length > 0;
    if (isChanged) {
      this.#skillDao.update({ id, ...own });
    }
    if (saysOther) {
      this.#skillVersionDao.create({ skillId: id, ...next });
    }
    if (isChanged || saysOther) {
      this.#changes.emit();
    }
    return this.#saved(id);
  }

  /** Deletes the skill with its versions. Throws `NotFoundError` when there is no such skill. */
  delete(id: string): void {
    this.#require(id);
    this.#beforeDelete(id);
    this.#skillDao.delete({ id });
    this.#changes.emit();
  }

  /** What changes of the skill's own, which is no version's: its name and whether a message can call it, where they are others than it has. */
  #ownChanges(skill: SkillModel, { name, isUserInvocable }: Pick<SkillChanges, 'name' | 'isUserInvocable'>) {
    return {
      ...(name === undefined || name === skill.name ? {} : { name }),
      ...(isUserInvocable === undefined || isUserInvocable === skill.isUserInvocable ? {} : { isUserInvocable })
    };
  }

  /** The skill and its latest version, as they are saved. Throws unless there is such a skill. */
  #require(id: string): { readonly skill: SkillModel; readonly latest: SkillVersionModel } {
    const skill = this.#skillDao.get({ id });
    const latest = this.#skillVersionDao.getLatest({ skillId: id });
    if (!skill || !latest) {
      throw new NotFoundError('Skill', id);
    }
    return { skill, latest };
  }

  #saved(id: string): Skill {
    const { skill, latest } = this.#require(id);
    return toSkill(skill, latest);
  }

  #requireFreeName(name: string): void {
    const holder = this.#skillDao.getByName({ name });
    if (holder) {
      throw new ConflictError(`There is already a skill named ${holder.name}`);
    }
  }
}
