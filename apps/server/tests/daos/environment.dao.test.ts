import Database from 'better-sqlite3';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { DEFAULT_ENVIRONMENT_ID } from '../../src/db/schemas/environment.schema.ts';
import { NotFoundError } from '../../src/models/error.model.ts';
import { type TestDb, createTestDb } from '../utils/test-db.ts';

const MIGRATIONS = path.resolve(import.meta.dirname, '../../db/migrations');

describe('environment.dao', () => {
  let daos: TestDb;
  beforeEach(() => {
    daos = createTestDb();
  });
  afterEach(() => {
    daos.close();
  });

  it('starts with the default environment, and lists it first, then the others by name', () => {
    daos.environmentDao.create({ name: 'website', folder: 'website' });
    daos.environmentDao.create({ name: 'App', folder: 'app' });

    expect(daos.environmentDao.listAll().map(({ name, isBuiltIn }) => [name, isBuiltIn])).toEqual([
      ['Default', true],
      ['App', false],
      ['website', false]
    ]);
    expect(daos.environmentDao.get({ id: DEFAULT_ENVIRONMENT_ID })).toMatchObject({ folder: 'default' });
  });

  it('finds one by its name in any case, and keeps two from sharing a name or a folder', () => {
    const { id } = daos.environmentDao.create({ name: 'App', folder: 'app' });

    expect(daos.environmentDao.getByName({ name: 'aPP' })?.id).toBe(id);
    expect(daos.environmentDao.getByName({ name: 'Other' })).toBeNull();
    expect(() => daos.environmentDao.create({ name: 'APP', folder: 'other' })).toThrow();
    expect(() => daos.environmentDao.create({ name: 'Other', folder: 'app' })).toThrow();
  });

  it('changes and deletes one, and throws when it is not there', () => {
    const { id } = daos.environmentDao.create({ name: 'App', folder: 'app' });

    expect(daos.environmentDao.update({ id, name: 'Shop' })).toMatchObject({ name: 'Shop', folder: 'app' });
    daos.environmentDao.delete({ id });

    expect(() => daos.environmentDao.update({ id, name: 'Other' })).toThrow(NotFoundError);
    expect(() => {
      daos.environmentDao.delete({ id });
    }).toThrow(NotFoundError);
  });

  it('leaves the threads there were where they work, and puts those without a message in the default one', () => {
    // Arrange
    const sqlite = new Database(':memory:');
    const files = readdirSync(MIGRATIONS).filter((name) => name.endsWith('.sql'));
    const ours = files.findIndex((name) => name.endsWith('_environments.sql'));
    const apply = (names: readonly string[]): void => {
      for (const name of names) {
        sqlite.exec(readFileSync(path.join(MIGRATIONS, name), 'utf8'));
      }
    };
    apply(files.slice(0, ours));
    sqlite.exec(`
      INSERT INTO threads (id, title, has_own_title, created_at, updated_at) VALUES ('said', 'a', 1, 1, 1), ('empty', 'b', 0, 1, 1);
      INSERT INTO thread_messages (id, thread_id, position, role, content, created_at) VALUES ('m', 'said', 1, 'user', 'hi', 1);
    `);

    // Act
    apply(files.slice(ours, ours + 1));

    // Assert
    expect(sqlite.prepare('SELECT id, environment_name AS name FROM threads ORDER BY id').all()).toEqual([
      { id: 'empty', name: 'Default' },
      { id: 'said', name: null }
    ]);
    sqlite.close();
  });
});
