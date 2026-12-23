import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { NotFoundError } from '../../../../src/platform/errors/not-found.error.ts';
import { type TestDb, createTestDb } from '../../../utils/test-db.ts';

const UNKNOWN_ID = '7d8f7a52-5f0e-4d5e-9a3b-0c5f2d1e8a11';

const said = { description: 'Writes release notes.', instructions: 'Group them by what changed.', files: [] };

describe('skill-version.dao', () => {
  let daos: TestDb;
  beforeEach(() => {
    daos = createTestDb();
  });
  afterEach(() => {
    daos.close();
  });

  it('adds a version after the latest, with its files, and says the skill is at that one', () => {
    // Arrange
    const { id: skillId } = daos.skillDao.create({ name: 'release-notes', ...said });
    const files = [{ path: 'scripts/list.sh', content: 'git log --oneline' }];

    // Act
    const added = daos.skillVersionDao.create({ skillId, ...said, instructions: 'Keep them short.', files });

    // Assert
    expect(added).toMatchObject({ version: 2, instructions: 'Keep them short.', files });
    expect(daos.skillDao.get({ id: skillId })?.version).toBe(2);
    expect(daos.skillVersionDao.getLatest({ skillId })?.id).toBe(added.id);
    expect(daos.skillVersionDao.listBySkill({ skillId }).map(({ version }) => version)).toEqual([2, 1]);
  });

  it('lists the latest version of every skill, and no earlier one', () => {
    const { id: notes } = daos.skillDao.create({ name: 'release-notes', ...said });
    const { id: review } = daos.skillDao.create({ name: 'code-review', ...said });
    daos.skillVersionDao.create({ skillId: notes, ...said, description: 'Writes a changelog.' });

    const latest = daos.skillVersionDao.listLatest().map(({ skillId, version }) => [skillId, version]);

    expect(latest).toHaveLength(2);
    expect(latest).toEqual(
      expect.arrayContaining([
        [notes, 2],
        [review, 1]
      ])
    );
  });

  it('has no version of a skill there is not, and adds none to it', () => {
    expect(daos.skillVersionDao.getLatest({ skillId: UNKNOWN_ID })).toBeNull();
    expect(() => daos.skillVersionDao.create({ skillId: UNKNOWN_ID, ...said })).toThrow(NotFoundError);
  });
});
