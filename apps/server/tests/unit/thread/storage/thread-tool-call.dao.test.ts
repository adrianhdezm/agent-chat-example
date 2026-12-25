import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { NotFoundError } from '../../../../src/platform/errors/not-found.error.ts';
import type { CreateThreadToolCallInput } from '../../../../src/thread/storage/thread-tool-call.schema.ts';
import { type TestDb, createTestDb, seedThread } from '../../../utils/test-db.ts';

function callOf(threadId: string, toolUseId = 't1'): CreateThreadToolCallInput {
  return { threadId, toolUseId, toolName: 'bash', nativeToolName: 'Bash', toolInput: { command: 'ls', nested: { all: true } } };
}

describe('thread-tool-call.dao', () => {
  let daos: TestDb;
  beforeEach(() => {
    daos = createTestDb();
  });
  afterEach(() => {
    daos.close();
  });

  it('keeps each call with its input, in one order with the messages and turns of its thread', () => {
    // Arrange
    const { id: threadId } = seedThread(daos);
    daos.threadMessageDao.create({ threadId, role: 'user', content: 'one' });

    // Act
    daos.threadToolCallDao.create(callOf(threadId, 't1'));
    daos.threadTurnDao.create({
      threadId,
      outcome: 'completed',
      durationMs: 1,
      inputTokens: 0,
      cachedInputTokens: 0,
      cacheWriteInputTokens: 0,
      outputTokens: 0
    });
    daos.threadToolCallDao.create(callOf(threadId, 't2'));

    // Assert
    const { toolInput } = callOf(threadId);
    expect(daos.threadToolCallDao.listByThread({ threadId })).toMatchObject([
      { toolUseId: 't1', toolInput, status: 'running', seq: 2 },
      { toolUseId: 't2', toolInput, status: 'running', seq: 4 }
    ]);
  });

  it('says how the last call with an id ended, as Codex uses its ids again, and only in its thread', () => {
    // Arrange
    const { id: threadId } = seedThread(daos);
    const { id: other } = seedThread(daos);
    for (const id of [threadId, threadId, other]) {
      daos.threadToolCallDao.create(callOf(id));
    }

    // Act
    daos.threadToolCallDao.finish({ threadId, toolUseId: 't1', isError: true });
    daos.threadToolCallDao.finish({ threadId, toolUseId: 'unknown', isError: false });

    // Assert
    const statuses = (id: string) => daos.threadToolCallDao.listByThread({ threadId: id }).map(({ status }) => status);
    expect(statuses(threadId)).toEqual(['running', 'failed']);
    expect(statuses(other)).toEqual(['running']);
  });

  it('goes with its thread, and refuses a call for one there is not', () => {
    const { id: threadId } = seedThread(daos);
    daos.threadToolCallDao.create(callOf(threadId));

    daos.threadDao.delete({ id: threadId });

    expect(daos.threadToolCallDao.listByThread({ threadId })).toEqual([]);
    expect(() => daos.threadToolCallDao.create(callOf(threadId))).toThrow(NotFoundError);
  });
});
