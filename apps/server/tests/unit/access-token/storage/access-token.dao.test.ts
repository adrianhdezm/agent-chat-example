import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { NotFoundError } from '../../../../src/platform/errors/not-found.error.ts';
import { type TestDb, createTestDb } from '../../../utils/test-db.ts';

const tokenNamed = (name: string) => ({ id: crypto.randomUUID(), name, sealedValue: `sealed-${name}` });

describe('access-token.dao', () => {
  let daos: TestDb;
  beforeEach(() => {
    daos = createTestDb();
  });
  afterEach(() => {
    daos.close();
  });

  it('lists the tokens by name, finds one by it, and keeps two from sharing one', () => {
    const tracker = daos.accessTokenDao.create(tokenNamed('tracker'));
    const github = daos.accessTokenDao.create(tokenNamed('github'));

    expect(daos.accessTokenDao.listAll()).toEqual([github, tracker]);
    expect(daos.accessTokenDao.getByName({ name: 'github' })).toEqual(github);
    expect(daos.accessTokenDao.getByName({ name: 'wiki' })).toBeNull();
    expect(() => daos.accessTokenDao.create(tokenNamed('github'))).toThrow();
  });

  it('changes what is given of a token, and deletes it', () => {
    const { id } = daos.accessTokenDao.create(tokenNamed('github'));

    expect(daos.accessTokenDao.update({ id, name: 'code' })).toMatchObject({ name: 'code', sealedValue: 'sealed-github' });
    expect(daos.accessTokenDao.update({ id, sealedValue: 'other' })).toMatchObject({ name: 'code', sealedValue: 'other' });
    daos.accessTokenDao.delete({ id });
    expect(daos.accessTokenDao.get({ id })).toBeNull();
  });

  it('throws when the token to change or delete is not there', () => {
    const id = crypto.randomUUID();

    expect(() => daos.accessTokenDao.update({ id, name: 'code' })).toThrow(NotFoundError);
    expect(() => {
      daos.accessTokenDao.delete({ id });
    }).toThrow(NotFoundError);
  });
});
