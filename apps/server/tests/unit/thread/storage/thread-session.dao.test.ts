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

  it('is where it says once it is saved again, and no longer to go back to an earlier time', () => {
    const { id: threadId } = seedThread(daos);
    daos.threadSessionDao.save({ threadId, harness: 'claude', resumeState: { sessionId: 's1' } });
    daos.threadDao.rewind({ id: threadId, seq: 1, sessionBefore: { sessionId: 's1', lastMessageId: 'm1' } });

    daos.threadSessionDao.save({ threadId, harness: 'claude', resumeState: { sessionId: 's2' } });

    expect(daos.threadSessionDao.get({ threadId })).toMatchObject({ resumeState: { sessionId: 's2' }, rewindTo: null });
  });

  it('forgets a thread’s session, with what its messages keep of it, and does not mind when there is none', () => {
    const { id: threadId } = seedThread(daos);
    daos.threadSessionDao.save({ threadId, harness: 'claude', resumeState: { sessionId: 's1' } });
    daos.threadMessageDao.create({ threadId, role: 'user', content: 'hi', sessionBefore: { sessionId: 's1' } });

    daos.threadSessionDao.delete({ threadId });
    daos.threadSessionDao.delete({ threadId });

    expect(daos.threadSessionDao.get({ threadId })).toBeNull();
    expect(daos.threadMessageDao.listByThread({ threadId })[0]?.sessionBefore).toBeNull();
  });

  it('refuses a session for a thread there is not', () => {
    expect(() => daos.threadSessionDao.save({ threadId: crypto.randomUUID(), harness: 'claude', resumeState: {} })).toThrow();
  });
});
