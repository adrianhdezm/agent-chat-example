import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ServerEvent } from '@agent-chat/protocol';

import { LiveThreadRegistry } from '../../../src/real-time/live-thread-registry.ts';
import { fakeHarness, sessionResumable, turnEnded } from '../../utils/fake-agent.ts';
import { type TestDb, createTestDb, seedThread } from '../../utils/test-db.ts';

describe('live-thread-registry', () => {
  let daos: TestDb;
  beforeEach(() => {
    daos = createTestDb();
  });
  afterEach(() => {
    daos.close();
  });

  /** A server that starts on the database the last one left. */
  function startServer() {
    const { agents, harness } = fakeHarness();
    const registry = new LiveThreadRegistry(daos, harness);
    registry.endInterruptedTurns();
    const statusOf = (id: string) => {
      const thread = daos.threadDao.get({ id });
      return thread && registry.describe(thread).status;
    };
    return { agents, registry, statusOf };
  }

  /** What a client that opens the thread is told first. */
  function opened(registry: LiveThreadRegistry, threadId: string): ServerEvent | undefined {
    const events: ServerEvent[] = [];
    registry.open(threadId)?.subscribe((event) => events.push(event));
    return events[0];
  }

  it('keeps a thread whose agent finished unseen as finished after a restart, until someone opens it', async () => {
    // Arrange
    const before = startServer();
    const { id } = before.registry.create();
    before.registry.open(id)?.send('hi');
    before.agents[0]?.emit(turnEnded());
    await vi.waitFor(() => {
      expect(before.statusOf(id)).toBe('finished');
    });
    before.registry.closeAll();

    // Act
    const after = startServer();

    // Assert
    expect(after.statusOf(id)).toBe('finished');
    opened(after.registry, id);
    expect(after.statusOf(id)).toBe('waiting');
  });

  it('ends a turn the server stopped in as interrupted, after the message it was on, and the thread as unseen', () => {
    // Arrange
    const before = startServer();
    const { id } = before.registry.create();
    before.registry.open(id)?.send('hi');
    expect(before.statusOf(id)).toBe('working');
    before.registry.closeAll();

    // Act
    const after = startServer();

    // Assert
    const [message] = daos.threadMessageDao.listByThread({ threadId: id });
    expect(after.statusOf(id)).toBe('finished');
    expect(opened(after.registry, id)).toMatchObject({
      type: 'subscribed',
      isWorking: false,
      messages: [{ role: 'user', content: 'hi' }],
      turns: [{ outcome: 'interrupted', lastMessageId: message?.id }]
    });
  });

  it('has a thread’s agent continue its session after a restart', async () => {
    // Arrange
    const before = startServer();
    const { id } = before.registry.create();
    before.registry.open(id)?.send('Remember pelican');
    before.agents[0]?.emit(sessionResumable('s1'), turnEnded());
    await vi.waitFor(() => {
      expect(before.statusOf(id)).toBe('finished');
    });
    before.registry.closeAll();

    // Act
    const after = startServer();
    after.registry.open(id)?.send('Which word?');

    // Assert
    expect(after.agents[0]?.resumedFrom).toEqual({ harness: 'claude', data: { sessionId: 's1' } });
  });

  it('forgets a thread’s session with the thread', () => {
    const { registry } = startServer();
    const { id } = registry.create();
    daos.threadSessionDao.save({ threadId: id, harness: 'claude', resumeState: { sessionId: 's1' } });

    registry.delete(id);

    expect(daos.threadSessionDao.get({ threadId: id })).toBeNull();
  });

  it('leaves alone the threads that were not working when the server stopped', () => {
    const idle = seedThread(daos);

    const { statusOf } = startServer();

    expect(daos.threadTurnDao.listByThread({ threadId: idle.id })).toEqual([]);
    expect(statusOf(idle.id)).toBe('waiting');
  });

  it('says a thread is gone once deleted, and only once', () => {
    const { registry } = startServer();
    const { id } = registry.create('Plans');

    expect(registry.delete(id)).toBe(true);
    expect(registry.delete(id)).toBe(false);
    expect(registry.open(id)).toBeUndefined();
  });
});
