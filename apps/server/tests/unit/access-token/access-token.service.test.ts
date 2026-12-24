import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AccessTokenService } from '../../../src/access-token/access-token.service.ts';
import { ConflictError } from '../../../src/platform/errors/conflict.error.ts';
import { NotFoundError } from '../../../src/platform/errors/not-found.error.ts';
import { SecretBox } from '../../../src/platform/lib/secret-box.ts';
import { type TestDb, createTestDb } from '../../utils/test-db.ts';

const github = { name: 'github', value: 'known-secret' };

describe('access-token.service', () => {
  const beforeDelete = vi.fn<(tokenId: string) => void>();
  let daos: TestDb;
  let tokens: AccessTokenService;
  beforeEach(() => {
    beforeDelete.mockReset();
    daos = createTestDb();
    tokens = new AccessTokenService(daos.db, { secretBox: new SecretBox(randomBytes(32)), beforeDelete });
  });
  afterEach(() => {
    daos.close();
  });

  const sealedOf = (id: string) => daos.accessTokenDao.get({ id })?.sealedValue;

  it('says a token by its name, and neither says nor saves its value as it is', () => {
    const created = tokens.create(github);

    expect(created).toMatchObject({ name: 'github', isReadable: true });
    expect(tokens.list()).toEqual([created]);
    expect(tokens.find(created.id)).toEqual(created);
    expect(tokens.find(crypto.randomUUID())).toBeNull();
    expect(JSON.stringify([created, daos.accessTokenDao.listAll()])).not.toContain(github.value);
  });

  it('keeps the value of a token that gets another name, and replaces it when one is given', () => {
    const { id } = tokens.create(github);
    const before = sealedOf(id);

    expect(tokens.update(id, { name: 'code' })).toMatchObject({ name: 'code', isReadable: true });
    expect(sealedOf(id)).toBe(before);
    expect(tokens.update(id, { value: 'known-other' })).toMatchObject({ name: 'code', isReadable: true });
    expect(sealedOf(id)).not.toBe(before);
  });

  it('cannot read a value that was put with another token in the database', () => {
    const { id } = tokens.create(github);
    const other = tokens.create({ name: 'tracker', value: 'known-other' });

    daos.accessTokenDao.update({ id: other.id, sealedValue: sealedOf(id) });

    expect(tokens.find(other.id)?.isReadable).toBe(false);
  });

  it('cannot read a token once the key is another, still knows its name, and takes a new value', () => {
    const { id } = tokens.create(github);

    const later = new AccessTokenService(daos.db, { secretBox: new SecretBox(randomBytes(32)), beforeDelete });

    expect(later.list()).toMatchObject([{ name: 'github', isReadable: false }]);
    expect(later.update(id, { name: 'code' }).isReadable).toBe(false);
    expect(later.update(id, { value: 'known-other' }).isReadable).toBe(true);
  });

  it('saves no token without a key to encrypt it with', () => {
    const { id } = tokens.create(github);
    const before = daos.accessTokenDao.listAll();
    const keyless = new AccessTokenService(daos.db, { secretBox: null, beforeDelete });

    expect(() => keyless.create({ name: 'tracker', value: 'known-other' })).toThrow(ConflictError);
    expect(() => keyless.update(id, { name: 'code', value: 'known-other' })).toThrow(ConflictError);

    expect(daos.accessTokenDao.listAll()).toEqual(before);
    expect(keyless.list()).toMatchObject([{ name: 'github', isReadable: false }]);
  });

  it('changes nothing of a token when its new name is taken, or when there is none', () => {
    const { id } = tokens.create(github);
    tokens.create({ ...github, name: 'tracker' });
    const before = daos.accessTokenDao.listAll();

    expect(() => tokens.create(github)).toThrow(ConflictError);
    expect(() => tokens.update(id, { name: 'tracker', value: 'known-other' })).toThrow(ConflictError);
    expect(() => tokens.update(crypto.randomUUID(), { name: 'code' })).toThrow(NotFoundError);

    expect(daos.accessTokenDao.listAll()).toEqual(before);
  });

  it('tells what includes a token before it is deleted, and keeps it when that fails', () => {
    const { id } = tokens.create(github);
    beforeDelete.mockImplementationOnce(() => {
      throw new Error('locked');
    });

    expect(() => {
      tokens.delete(id);
    }).toThrow('locked');
    expect(tokens.find(id)).not.toBeNull();

    beforeDelete.mockImplementationOnce(() => {
      expect(tokens.find(id)).not.toBeNull();
    });
    tokens.delete(id);
    expect(beforeDelete).toHaveBeenLastCalledWith(id);
    expect(tokens.find(id)).toBeNull();
  });

  it('says the tokens changed when one is created, changed or deleted, and not when a change changes nothing', () => {
    const onChange = vi.fn();
    tokens.onAccessTokensChange(onChange);

    const { id } = tokens.create(github);
    tokens.update(id, { name: github.name });
    tokens.update(id, { value: github.value });
    tokens.delete(id);

    expect(onChange).toHaveBeenCalledTimes(3);
  });
});
