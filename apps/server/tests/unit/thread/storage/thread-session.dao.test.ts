import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { type TestDb, createTestDb, seedThread } from '../../../utils/test-db.ts';

describe('thread-session.dao', () => {
  let daos: TestDb;
  beforeEach(() => {
    daos = createTestDb();
  });
  afterEach(() => {
    daos.close();
  });

  it('keeps one session per thread, the last one saved', () => {
    const { id: threadId } = seedThread(daos);

    daos.threadSessionDao.save({ threadId, harness: 'claude', resumeState: { sessionId: 's1' } });
    daos.threadSessionDao.save({ threadId, harness: 'claude', resumeState: { sessionId: 's2', nested: [1, null, 'x'] } });

    expect(daos.threadSessionDao.get({ threadId })).toMatchObject({
      threadId,
      harness: 'claude',
      resumeState: { sessionId: 's2', nested: [1, null, 'x'] }
    });
  });

  it('forgets a thread’s session, and does not mind when there is none', () => {
    const { id: threadId } = seedThread(daos);
    daos.threadSessionDao.save({ threadId, harness: 'claude', resumeState: { sessionId: 's1' } });

    daos.threadSessionDao.delete({ threadId });
    daos.threadSessionDao.delete({ threadId });

    expect(daos.threadSessionDao.get({ threadId })).toBeNull();
  });

  it('refuses a session for a thread there is not', () => {
    expect(() => daos.threadSessionDao.save({ threadId: crypto.randomUUID(), harness: 'claude', resumeState: {} })).toThrow();
  });
});
