import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BUILT_IN_AGENT_ID } from '../../src/db/schemas/agent.schema.ts';
import { NotFoundError } from '../../src/models/error.model.ts';
import { type TestDb, createTestDb, seedThread } from '../utils/test-db.ts';

describe('thread.dao', () => {
  let daos: TestDb;
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z') });
    daos = createTestDb();
  });
  afterEach(() => {
    daos.close();
    vi.useRealTimers();
  });

  it('creates a thread on Claude unless told, with no tokens, nothing seen or finished, and no turn under way', () => {
    const thread = daos.threadDao.create({ title: 'Plans', hasOwnTitle: true });

    expect(daos.threadDao.get(thread)).toEqual({
      id: thread.id,
      title: 'Plans',
      hasOwnTitle: true,
      agentId: BUILT_IN_AGENT_ID.claude,
      agentName: 'Claude',
      harness: 'claude',
      model: null,
      instructions: '',
      environmentId: null,
      environmentName: null,
      environmentText: '',
      canWrite: true,
      startBranch: null,
      workingCopyId: null,
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-01-01T00:00:00Z'),
      lastSeenAt: null,
      lastFinishedAt: null,
      activeTurnStartedAt: null,
      inputTokens: 0,
      cachedInputTokens: 0,
      outputTokens: 0
    });
  });

  it('lists the most recently active thread first, and the older of two as active by its id', () => {
    // Arrange
    const first = seedThread(daos, 'first');
    vi.advanceTimersByTime(1000);
    seedThread(daos, 'second');
    vi.advanceTimersByTime(1000);

    // Act
    daos.threadMessageDao.create({ threadId: first.id, role: 'user', content: 'hello' });

    // Assert
    expect(daos.threadDao.listAll().map(({ title }) => title)).toEqual(['first', 'second']);
  });

  it('lists only the threads whose turn is under way', () => {
    const working = seedThread(daos, 'working');
    seedThread(daos, 'waiting');

    daos.threadDao.update({ id: working.id, activeTurnStartedAt: new Date() });

    expect(daos.threadDao.listWithActiveTurn().map(({ title }) => title)).toEqual(['working']);
  });

  it('changes only what it is given', () => {
    const thread = seedThread(daos);

    const updated = daos.threadDao.update({ id: thread.id, title: 'Renamed', hasOwnTitle: true });

    expect(updated).toEqual({ ...thread, title: 'Renamed', hasOwnTitle: true });
  });

  it('deletes a thread with its messages and turns', () => {
    // Arrange
    const thread = seedThread(daos);
    const kept = seedThread(daos);
    daos.threadMessageDao.create({ threadId: thread.id, role: 'user', content: 'hi' });
    daos.threadTurnDao.create({
      threadId: thread.id,
      outcome: 'completed',
      durationMs: 1,
      inputTokens: 1,
      cachedInputTokens: 0,
      outputTokens: 1
    });

    // Act
    daos.threadDao.delete(thread);

    // Assert
    expect(daos.threadDao.listAll()).toEqual([kept]);
    expect(daos.threadMessageDao.listByThread({ threadId: thread.id })).toEqual([]);
    expect(daos.threadTurnDao.listByThread({ threadId: thread.id })).toEqual([]);
  });

  it.each([
    ['update', () => daos.threadDao.update({ id: crypto.randomUUID(), title: 'x' })],
    [
      'delete',
      () => {
        daos.threadDao.delete({ id: crypto.randomUUID() });
      }
    ]
  ])('refuses to %s a thread there is not', (_case, act) => {
    expect(act).toThrow(NotFoundError);
  });

  it('gets nothing for a thread there is not', () => {
    expect(daos.threadDao.get({ id: crypto.randomUUID() })).toBeNull();
  });
});
