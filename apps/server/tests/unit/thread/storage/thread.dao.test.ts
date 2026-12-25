import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BUILT_IN_AGENT_ID } from '../../../../src/agent/agent.constants.ts';
import { NotFoundError } from '../../../../src/platform/errors/not-found.error.ts';
import { type TestDb, createTestDb, seedThread } from '../../../utils/test-db.ts';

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
      projectId: null,
      hasOwnTitle: true,
      agentId: BUILT_IN_AGENT_ID.claude,
      agentName: 'Claude',
      harness: 'claude',
      model: null,
      effort: null,
      instructions: '',
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-01-01T00:00:00Z'),
      lastSeenAt: null,
      lastFinishedAt: null,
      hasBegun: false,
      activeTurnStartedAt: null,
      inputTokens: 0,
      cachedInputTokens: 0,
      cacheWriteInputTokens: 0,
      outputTokens: 0,
      lastSeq: 0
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
      cacheWriteInputTokens: 0,
      outputTokens: 1
    });

    // Act
    daos.threadDao.delete(thread);

    // Assert
    expect(daos.threadDao.listAll()).toEqual([kept]);
    expect(daos.threadMessageDao.listByThread({ threadId: thread.id })).toEqual([]);
    expect(daos.threadTurnDao.listByThread({ threadId: thread.id })).toEqual([]);
  });

  describe('rewinding', () => {
    const turn = {
      outcome: 'completed',
      durationMs: 1,
      inputTokens: 100,
      cachedInputTokens: 40,
      cacheWriteInputTokens: 20,
      outputTokens: 5
    } as const;
    const tool = { toolUseId: 't1', toolName: 'bash', nativeToolName: 'Bash', toolInput: {} };

    /** A thread with two questions, each with a tool call, a reply and a turn, and another thread with one message. */
    function seedTwoTurns() {
      const { id: threadId } = seedThread(daos);
      const other = seedThread(daos);
      daos.threadMessageDao.create({ threadId: other.id, role: 'user', content: 'elsewhere', sessionBefore: { sessionId: 'other' } });
      const said = ['one', 'two'].map((content) => {
        const message = daos.threadMessageDao.create({ threadId, role: 'user', content, sessionBefore: { before: content } });
        daos.threadToolCallDao.create({ threadId, ...tool });
        daos.threadMessageDao.create({ threadId, role: 'assistant', content: `Reply to ${content}` });
        daos.threadTurnDao.create({ threadId, ...turn });
        return message;
      });
      daos.threadSessionDao.save({ threadId, harness: 'claude', resumeState: { sessionId: 's1' } });
      return { threadId, other, said };
    }

    it('takes everything kept of a thread from a place on out of it, with the tokens of those turns, and leaves the rest', () => {
      // Arrange
      const { threadId, other, said } = seedTwoTurns();
      const second = said[1];

      // Act
      daos.threadDao.rewind({ id: threadId, seq: second?.seq ?? 0, sessionBefore: { sessionId: 's1', lastMessageId: 'm1' } });

      // Assert
      expect(daos.threadMessageDao.listByThread({ threadId }).map(({ content }) => content)).toEqual(['one', 'Reply to one']);
      expect(daos.threadToolCallDao.listByThread({ threadId })).toHaveLength(1);
      expect(daos.threadTurnDao.listByThread({ threadId })).toHaveLength(1);
      expect(daos.threadDao.get({ id: threadId })).toMatchObject({
        inputTokens: 100,
        cachedInputTokens: 40,
        cacheWriteInputTokens: 20,
        outputTokens: 5
      });
      expect(daos.threadMessageDao.listByThread({ threadId: other.id })).toHaveLength(1);
    });

    it('has the session go back to what continued it then, and keeps where it is', () => {
      const { threadId, said } = seedTwoTurns();

      daos.threadDao.rewind({ id: threadId, seq: said[1]?.seq ?? 0, sessionBefore: { sessionId: 's1', lastMessageId: 'm1' } });

      expect(daos.threadSessionDao.get({ threadId })).toMatchObject({
        resumeState: { sessionId: 's1' },
        rewindTo: { sessionId: 's1', lastMessageId: 'm1' }
      });
      expect(daos.threadMessageDao.listByThread({ threadId })[0]?.sessionBefore).toEqual({ before: 'one' });
    });

    it('forgets the session when nothing continued it then, with what the messages of that thread keep of it', () => {
      const { threadId, other, said } = seedTwoTurns();

      daos.threadDao.rewind({ id: threadId, seq: said[1]?.seq ?? 0, sessionBefore: null });

      expect(daos.threadSessionDao.get({ threadId })).toBeNull();
      expect(daos.threadMessageDao.listByThread({ threadId }).map(({ sessionBefore }) => sessionBefore)).toEqual([null, null]);
      expect(daos.threadMessageDao.listByThread({ threadId: other.id })[0]?.sessionBefore).toEqual({ sessionId: 'other' });
    });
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
