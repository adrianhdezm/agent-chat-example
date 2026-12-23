import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { NotFoundError } from '../../../../src/platform/errors/not-found.error.ts';
import type { CreateSkillInput } from '../../../../src/skill/storage/skill.schema.ts';
import { type TestDb, createTestDb } from '../../../utils/test-db.ts';

function skillNamed(name: string): CreateSkillInput {
  return { name, description: 'Writes release notes.', instructions: 'Group them by what changed.', files: [] };
}

describe('skill.dao', () => {
  let daos: TestDb;
  beforeEach(() => {
    daos = createTestDb();
  });
  afterEach(() => {
    daos.close();
  });

  it('creates a skill with its first version, and lists the skills by name', () => {
    const { id } = daos.skillDao.create(skillNamed('release-notes'));
    daos.skillDao.create(skillNamed('code-review'));

    expect(daos.skillDao.listAll().map(({ name, version }) => [name, version])).toEqual([
      ['code-review', 1],
      ['release-notes', 1]
    ]);
    expect(daos.skillVersionDao.listBySkill({ skillId: id })).toMatchObject([{ version: 1, description: 'Writes release notes.' }]);
  });

  it('finds a skill by its name, and keeps two from sharing one, leaving no version of the second', () => {
    const { id } = daos.skillDao.create(skillNamed('release-notes'));

    expect(daos.skillDao.getByName({ name: 'release-notes' })?.id).toBe(id);
    expect(daos.skillDao.getByName({ name: 'code-review' })).toBeNull();
    expect(() => daos.skillDao.create(skillNamed('release-notes'))).toThrow();
    expect(daos.skillVersionDao.listLatest()).toHaveLength(1);
  });

  it('renames a skill, which adds no version', () => {
    const { id } = daos.skillDao.create(skillNamed('release-notes'));

    daos.skillDao.update({ id, name: 'changelog' });

    expect(daos.skillDao.get({ id })).toMatchObject({ name: 'changelog', version: 1 });
  });

  it('deletes a skill with its versions', () => {
    const { id } = daos.skillDao.create(skillNamed('release-notes'));

    daos.skillDao.delete({ id });

    expect(daos.skillDao.get({ id })).toBeNull();
    expect(daos.skillVersionDao.listBySkill({ skillId: id })).toEqual([]);
  });

  it('throws when the skill to change or delete is not there', () => {
    const { id } = daos.skillDao.create(skillNamed('release-notes'));
    daos.skillDao.delete({ id });

    expect(() => daos.skillDao.update({ id, name: 'changelog' })).toThrow(NotFoundError);
    expect(() => {
      daos.skillDao.delete({ id });
    }).toThrow(NotFoundError);
  });
});
