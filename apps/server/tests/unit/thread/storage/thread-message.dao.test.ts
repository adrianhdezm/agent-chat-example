import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NotFoundError } from '../../../../src/platform/errors/not-found.error.ts';
import { type TestDb, createTestDb, seedThread } from '../../../utils/test-db.ts';

describe('thread-message.dao', () => {
  let daos: TestDb;
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z') });
    daos = createTestDb();
  });
  afterEach(() => {
    daos.close();
    vi.useRealTimers();
  });

  it('lists a thread’s messages in the order they were said, also within one millisecond', () => {
    // Arrange
    const thread = seedThread(daos);
    const other = seedThread(daos);

    // Act
    for (const content of ['one', 'two', 'three']) {
      daos.threadMessageDao.create({ threadId: thread.id, role: 'user', content });
      daos.threadMessageDao.create({ threadId: other.id, role: 'user', content: `other ${content}` });
    }

    // Assert
    expect(daos.threadMessageDao.listByThread({ threadId: thread.id }).map(({ content }) => content)).toEqual(['one', 'two', 'three']);
  });

  it('makes a message the thread’s last activity', () => {
    const thread = seedThread(daos);
    vi.advanceTimersByTime(5000);

    const message = daos.threadMessageDao.create({ threadId: thread.id, role: 'assistant', content: 'Hello.' });

    expect(message).toMatchObject({
      threadId: thread.id,
      role: 'assistant',
      content: 'Hello.',
      createdAt: new Date('2026-01-01T00:00:05Z')
    });
    expect(daos.threadDao.get(thread)?.updatedAt).toEqual(message.createdAt);
  });

  it('refuses a message for a thread there is not', () => {
    expect(() => daos.threadMessageDao.create({ threadId: crypto.randomUUID(), role: 'user', content: 'hi' })).toThrow(NotFoundError);
  });

  it('takes the text as it is, quotes and all', () => {
    const thread = seedThread(daos);
    const content = `Robert'); DROP TABLE threads;-- 50% \\ "done"`;

    daos.threadMessageDao.create({ threadId: thread.id, role: 'user', content });

    expect(daos.threadMessageDao.listByThread({ threadId: thread.id })[0]?.content).toBe(content);
    expect(daos.threadDao.listAll()).toHaveLength(1);
  });
});
