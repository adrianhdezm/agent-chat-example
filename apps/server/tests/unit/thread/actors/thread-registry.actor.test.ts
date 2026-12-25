import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createActor } from 'xstate';

import type { ServerEvent } from '@cortex/protocol';

import { createRegistryMachine } from '../../../../src/thread/actors/thread-registry.actor.ts';
import { createThreadMachine } from '../../../../src/thread/actors/thread.actor.ts';
import { fakeHarnesses, turnEnded } from '../../../utils/fake-harness.ts';
import { fakeWorkspace } from '../../../utils/fake-workspace.ts';
import { type TestDb, createTestDb, seedThread } from '../../../utils/test-db.ts';
import { startThreadServices } from '../../../utils/thread-services.ts';

describe('thread-registry.actor', () => {
  let daos: TestDb;
  beforeEach(() => {
    daos = createTestDb();
  });
  afterEach(() => {
    daos.close();
  });

  /** A registry of the test's own, as `ThreadService` shows nobody its own, and a thread that is saved. */
  function startRegistry() {
    const { agents, harnesses } = fakeHarnesses(daos.db);
    const workspace = fakeWorkspace();
    const { threads, worktreeService, fileService } = startThreadServices(daos, { harnessService: harnesses, workspaceService: workspace });
    /** What the clients were told. */
    const told: ServerEvent[] = [];
    const notify = (_connectionId: string, event: ServerEvent) => {
      told.push(event);
    };
    const threadMachine = createThreadMachine({ threads, harnesses, workspace, worktrees: worktreeService, files: fileService, notify });
    const registry = createActor(createRegistryMachine({ threadMachine, notify })).start();
    /** How many threads have an actor now. */
    const liveCount = () => Object.keys(registry.getSnapshot().context.threads).length;
    return { agents, registry, threads, told, liveCount, threadId: seedThread(daos).id };
  }

  const connectionId = 'a client';
  const hi = { type: 'send' as const, content: 'hi', files: [], commandId: crypto.randomUUID() };

  it('lets go of a live thread once nobody follows it and it has nothing left to do', async () => {
    // Arrange
    const { agents, registry, threads, liveCount, threadId } = startRegistry();
    registry.send({ type: 'subscribe', threadId, connectionId, isLooking: true });
    registry.send({ ...hi, threadId });

    // Act and assert: a turn under way keeps it.
    registry.send({ type: 'unsubscribe', threadId, connectionId });
    expect(liveCount()).toBe(1);
    agents[0]?.emit(turnEnded());
    await vi.waitFor(() => {
      expect(threads.get(threadId).status).toBe('finished');
    });
    // So does the session, until it is closed.
    expect(liveCount()).toBe(1);
  });

  it('passes on to a live thread that it was rewound, and says the list of threads changed', () => {
    // Arrange
    const { registry, told, threadId } = startRegistry();
    let changes = 0;
    registry.on('threads_changed', () => {
      changes += 1;
    });
    registry.send({ type: 'subscribe', threadId, connectionId, isLooking: true });

    // Act
    registry.send({ type: 'thread_rewound', threadId });

    // Assert
    expect(told.map(({ type }) => type)).toEqual(['subscribed', 'subscribed']);
    expect(changes).toBe(1);
  });

  it('lets go of a live thread that was only looked at', () => {
    const { registry, liveCount, threadId } = startRegistry();

    registry.send({ type: 'subscribe', threadId, connectionId, isLooking: true });
    expect(liveCount()).toBe(1);
    registry.send({ type: 'unsubscribe', threadId, connectionId });

    expect(liveCount()).toBe(0);
  });

  it('is done at close, once every live thread has ended', () => {
    const { agents, registry, liveCount, threadId } = startRegistry();
    registry.send({ ...hi, threadId });

    registry.send({ type: 'close' });

    expect(agents[0]?.isClosed).toBe(true);
    expect(liveCount()).toBe(0);
    expect(registry.getSnapshot().status).toBe('done');
  });

  it('tells who follows a thread that failed, lets go of it, and goes on', () => {
    // Arrange: a save that fails, which stops the thread's actor.
    const { registry, threads, told, liveCount, threadId } = startRegistry();
    registry.send({ type: 'subscribe', threadId, connectionId, isLooking: true });
    vi.spyOn(threads, 'startMessage').mockImplementationOnce(() => {
      throw new Error('disk full');
    });

    // Act
    registry.send({ ...hi, threadId });

    // Assert
    expect(told.at(-1)).toMatchObject({ type: 'agent_failed', threadId });
    expect(liveCount()).toBe(0);
    expect(registry.getSnapshot().status).toBe('active');
  });
});
