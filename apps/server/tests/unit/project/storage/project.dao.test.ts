import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { NotFoundError } from '../../../../src/platform/errors/not-found.error.ts';
import { type TestDb, createTestDb } from '../../../utils/test-db.ts';

describe('project.dao', () => {
  let daos: TestDb;
  beforeEach(() => {
    daos = createTestDb();
  });
  afterEach(() => {
    daos.close();
  });

  it('lists the projects by name, in any case', () => {
    for (const name of ['webshop', 'Finance', 'Admin']) {
      daos.projectDao.create({ name });
    }

    expect(daos.projectDao.listAll().map(({ name }) => name)).toEqual(['Admin', 'Finance', 'webshop']);
  });

  it('finds a project by its name in any case, and keeps two from sharing one', () => {
    const { id } = daos.projectDao.create({ name: 'Webshop' });

    expect(daos.projectDao.getByName({ name: 'wEBSHOP' })?.id).toBe(id);
    expect(daos.projectDao.getByName({ name: 'Finance' })).toBeNull();
    expect(() => daos.projectDao.create({ name: 'webshop' })).toThrow();
  });

  it('throws when the project to change or delete is not there', () => {
    const { id } = daos.projectDao.create({ name: 'Webshop' });
    daos.projectDao.delete({ id });

    expect(() => daos.projectDao.update({ id, name: 'Other' })).toThrow(NotFoundError);
    expect(() => {
      daos.projectDao.delete({ id });
    }).toThrow(NotFoundError);
  });
});
