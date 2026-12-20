import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { CreateThreadTurnInput } from '../../src/db/schemas/thread-turn.schema.ts';
import { NotFoundError } from '../../src/models/not-found-error.model.ts';
import { type TestDb, createTestDb, seedThread } from '../utils/test-db.ts';

const tokens = { inputTokens: 100, cachedInputTokens: 40, outputTokens: 5 };

function turnOf(threadId: string, outcome: CreateThreadTurnInput['outcome'] = 'completed'): CreateThreadTurnInput {
  return { threadId, outcome, durationMs: 1000, ...tokens };
}

describe('thread-turn.dao', () => {
  let daos: TestDb;
  beforeEach(() => {
    daos = createTestDb();
  });
  afterEach(() => {
    daos.close();
  });

  it('keeps each turn after the message it ended on, and their tokens as those of the thread', () => {
    // Arrange
    const { id: threadId } = seedThread(daos);

    // Act
    daos.threadTurnDao.create(turnOf(threadId, 'failed'));
    const first = daos.threadMessageDao.create({ threadId, role: 'user', content: 'one' });
    daos.threadTurnDao.create(turnOf(threadId, 'stopped'));
    const second = daos.threadMessageDao.create({ threadId, role: 'user', content: 'two' });
    daos.threadTurnDao.create(turnOf(threadId));

    // Assert
    expect(daos.threadTurnDao.listByThread({ threadId })).toMatchObject([
      { outcome: 'failed', lastMessageId: null },
      { outcome: 'stopped', lastMessageId: first.id },
      { outcome: 'completed', lastMessageId: second.id, durationMs: 1000, ...tokens }
    ]);
    expect(daos.threadDao.get({ id: threadId })).toMatchObject({ inputTokens: 300, cachedInputTokens: 120, outputTokens: 15 });
  });

  it('ends the turn that was under way', () => {
    const { id: threadId } = seedThread(daos);
    daos.threadDao.update({ id: threadId, activeTurnStartedAt: new Date() });

    daos.threadTurnDao.create(turnOf(threadId));

    expect(daos.threadDao.get({ id: threadId })?.activeTurnStartedAt).toBeNull();
  });

  it('refuses a turn for a thread there is not, and adds no tokens anywhere', () => {
    const thread = seedThread(daos);

    expect(() => daos.threadTurnDao.create(turnOf(crypto.randomUUID()))).toThrow(NotFoundError);
    expect(daos.threadDao.get(thread)).toMatchObject({ inputTokens: 0, outputTokens: 0 });
  });
});
