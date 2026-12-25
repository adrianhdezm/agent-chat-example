import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ThreadFileDao } from '../../../../src/thread/storage/thread-file.dao.ts';
import { type TestDb, createTestDb, seedThread } from '../../../utils/test-db.ts';

describe('thread-file.dao', () => {
  let daos: TestDb;
  let fileDao: ThreadFileDao;
  beforeEach(() => {
    daos = createTestDb();
    fileDao = new ThreadFileDao(daos.db);
  });
  afterEach(() => {
    daos.close();
  });

  const create = (threadId: string, filename: string, key = `${threadId}/${crypto.randomUUID()}/${filename}`) =>
    fileDao.create({ threadId, key, filename, contentType: 'text/plain', size: 5 });

  it('keeps a file with no message, and finds it only in its own thread', () => {
    const [one, other] = [seedThread(daos).id, seedThread(daos).id];

    const file = create(one, 'a.txt');

    expect(file).toMatchObject({ filename: 'a.txt', commandId: null });
    expect(file.createdAt).toBeInstanceOf(Date);
    expect(fileDao.get({ id: file.id, threadId: one })).toEqual(file);
    expect(fileDao.get({ id: file.id, threadId: other })).toBeNull();
    expect(fileDao.listByThread({ threadId: other })).toEqual([]);
  });

  it('takes two files of one name, but never two in one place', () => {
    const { id: threadId } = seedThread(daos);
    const { key } = create(threadId, 'a.txt');

    expect(create(threadId, 'a.txt').key).not.toBe(key);
    expect(() => create(threadId, 'a.txt', key)).toThrow('UNIQUE');
  });

  it('has files go with a message in the order they are named, until they are taken from it', () => {
    // Arrange
    const { id: threadId } = seedThread(daos);
    const [first, second] = [create(threadId, 'a.txt'), create(threadId, 'b.txt')];
    const listed = () => fileDao.listByThread({ threadId }).map(({ filename, commandId }) => [filename, commandId]);

    // Act and assert
    fileDao.attach({ ids: [second.id, first.id], commandId: 'one' });
    expect(listed()).toEqual([
      ['b.txt', 'one'],
      ['a.txt', 'one']
    ]);
    fileDao.detach({ ids: [second.id] });
    expect(listed()).toEqual([
      ['b.txt', null],
      ['a.txt', 'one']
    ]);
  });

  it('forgets a file that is deleted, and every file of a thread that is', () => {
    const { id: threadId } = seedThread(daos);
    const [gone, kept] = [create(threadId, 'a.txt'), create(threadId, 'b.txt')];

    fileDao.delete({ id: gone.id });
    expect(fileDao.listByThread({ threadId })).toEqual([kept]);

    daos.threadDao.delete({ id: threadId });
    expect(fileDao.listByThread({ threadId })).toEqual([]);
  });
});
