import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ServerEvent } from '@cortex/protocol';

import { BUILT_IN_AGENT_ID } from '../../src/db/schemas/agent.schema.ts';
import { NotFoundError } from '../../src/models/not-found-error.model.ts';
import { AgentService } from '../../src/services/agent.service.ts';
import type { LiveThreadRegistryService } from '../../src/services/live-thread-registry.service.ts';
import { fakeChoice, sessionResumable, turnEnded } from '../utils/fake-harness.ts';
import { fakeWorkspace } from '../utils/fake-workspace.ts';
import { type TestDb, createTestDb, seedThread } from '../utils/test-db.ts';
import { startThreadServices } from '../utils/thread-services.ts';

describe('thread.service and live-thread-registry.service', () => {
  let daos: TestDb;
  beforeEach(() => {
    daos = createTestDb();
  });
  afterEach(() => {
    daos.close();
  });

  /** A server that starts on the database the last one left. */
  function startServer() {
    const { agents, choice } = fakeChoice();
    const { registry, threads } = startThreadServices(daos, choice, fakeWorkspace());
    threads.endInterruptedTurns();
    const statusOf = (id: string) => threads.get(id).status;
    return { agents, registry, threads, statusOf };
  }

  /** What a client that opens the thread is told first. */
  function opened(registry: LiveThreadRegistryService, threadId: string): ServerEvent | undefined {
    const events: ServerEvent[] = [];
    registry.open(threadId).subscribe((event) => events.push(event));
    return events[0];
  }

  it('keeps a thread whose agent finished unseen as finished after a restart, until someone opens it', async () => {
    // Arrange
    const before = startServer();
    const { id } = before.threads.create();
    before.registry.open(id).send('hi');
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
    const { id } = before.threads.create();
    before.registry.open(id).send('hi');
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
      turns: [{ outcome: 'interrupted', seq: (message?.seq ?? 0) + 1 }]
    });
  });

  it('keeps a message that waited for the turn the server stopped in', () => {
    const { registry, threads } = startServer();
    const { id } = threads.create();
    registry.open(id).send('one');
    registry.open(id).send('two');

    registry.closeAll();

    expect(daos.threadMessageDao.listByThread({ threadId: id }).map(({ content }) => content)).toEqual(['one', 'two']);
  });

  it('keeps what the agent had written of a reply when the server stops, unless it was blank', async () => {
    // Arrange
    const before = startServer();
    const [written, blank] = [before.threads.create(), before.threads.create()];
    before.registry.open(written.id).send('Count');
    before.registry.open(blank.id).send('Count');
    before.agents[0]?.emit({ type: 'text_delta', text: '1, 2,' }, { type: 'text_delta', text: ' 3' });
    before.agents[1]?.emit({ type: 'text_delta', text: '\n' });
    await vi.waitFor(() => {
      expect(opened(before.registry, written.id)).toMatchObject({ partialReply: '1, 2, 3' });
    });

    // Act
    before.registry.closeAll();
    const after = startServer();

    // Assert
    const reply = daos.threadMessageDao.listByThread({ threadId: written.id }).at(-1);
    expect(opened(after.registry, written.id)).toMatchObject({
      messages: [{ content: 'Count' }, { role: 'assistant', content: '1, 2, 3' }],
      partialReply: null,
      turns: [{ outcome: 'interrupted', seq: (reply?.seq ?? 0) + 1 }]
    });
    expect(daos.threadMessageDao.listByThread({ threadId: blank.id })).toHaveLength(1);
  });

  it('lets go of a reply under way with the thread it is in', async () => {
    const { agents, registry, threads } = startServer();
    const { id } = threads.create();
    registry.open(id).send('Count');
    agents[0]?.emit({ type: 'text_delta', text: '1, 2' });
    await vi.waitFor(() => {
      expect(opened(registry, id)).toMatchObject({ partialReply: '1, 2' });
    });

    threads.delete(id);
    expect(daos.threadMessageDao.listByThread({ threadId: id })).toEqual([]);
  });

  it('has a thread’s agent continue its session after a restart', async () => {
    // Arrange
    const before = startServer();
    const { id } = before.threads.create();
    before.registry.open(id).send('Remember pelican');
    before.agents[0]?.emit(sessionResumable('s1'), turnEnded());
    await vi.waitFor(() => {
      expect(before.statusOf(id)).toBe('finished');
    });
    before.registry.closeAll();

    // Act
    const after = startServer();
    after.registry.open(id).send('Which word?');

    // Assert
    expect(after.agents[0]?.resumedFrom).toEqual({ harness: 'claude', data: { sessionId: 's1' } });
  });

  it('forgets a thread’s session with the thread', () => {
    const { threads } = startServer();
    const { id } = threads.create();
    daos.threadSessionDao.save({ threadId: id, harness: 'claude', resumeState: { sessionId: 's1' } });

    threads.delete(id);

    expect(daos.threadSessionDao.get({ threadId: id })).toBeNull();
  });

  it('puts the threads of a deleted agent with the built-in one of the harness they run on, which starts anew', () => {
    // Arrange
    const { agents, registry, threads } = startServer();
    const agentService = new AgentService(daos.agentDao, threads);
    const reviewer = agentService.create({ name: 'Reviewer', harness: 'claude', model: 'opus', instructions: 'Review.' });
    const other = agentService.create({ name: 'Other', harness: 'claude', model: null, instructions: '' });
    const begin = (agentId: string): string => {
      const { id } = threads.create();
      registry.open(id).send('hi', { agentId: agentId });
      daos.threadSessionDao.save({ threadId: id, harness: 'claude', resumeState: { sessionId: id } });
      return id;
    };
    const onClaude = begin(reviewer.id);
    agentService.update(reviewer.id, { harness: 'codex' });
    const onCodex = begin(reviewer.id);
    const withOther = begin(other.id);
    const onThreadsChange = vi.fn();
    threads.onThreadsChange(onThreadsChange);

    // Act
    agentService.delete(reviewer.id);

    // Assert
    const plain = { model: null, instructions: '' };
    expect(daos.threadDao.get({ id: onClaude })).toMatchObject({ agentId: BUILT_IN_AGENT_ID.claude, agentName: 'Claude', ...plain });
    expect(daos.threadDao.get({ id: onCodex })).toMatchObject({ agentId: BUILT_IN_AGENT_ID.codex, agentName: 'Codex', ...plain });
    expect(daos.threadDao.get({ id: withOther })).toMatchObject({ agentId: other.id, agentName: 'Other' });
    expect([onClaude, onCodex, withOther].map((threadId) => daos.threadSessionDao.get({ threadId }) !== null)).toEqual([
      false,
      false,
      true
    ]);
    expect(agents.map(({ isClosed }) => isClosed)).toEqual([false, false, false]);
    expect(onThreadsChange).toHaveBeenCalledOnce();
  });

  it('says a thread is with its deleted agent until the turn that agent is on has ended', async () => {
    // Arrange
    const { agents, registry, threads } = startServer();
    const agentService = new AgentService(daos.agentDao, threads);
    const reviewer = agentService.create({ name: 'Reviewer', harness: 'claude', model: null, instructions: 'Review.' });
    const { id } = threads.create();
    registry.open(id).send('hi', { agentId: reviewer.id });
    const agentOf = () => threads.get(id).agent.name;

    // Act and assert
    agentService.delete(reviewer.id);
    expect(agentOf()).toBe('Reviewer');
    agents[0]?.emit(turnEnded());
    await vi.waitFor(() => {
      expect(agentOf()).toBe('Claude');
    });
  });

  it('leaves alone the threads that were not working when the server stopped', () => {
    const idle = seedThread(daos);

    const { statusOf } = startServer();

    expect(daos.threadTurnDao.listByThread({ threadId: idle.id })).toEqual([]);
    expect(statusOf(idle.id)).toBe('waiting');
  });

  it('says a thread is gone once deleted, and only once', () => {
    const { registry, threads } = startServer();
    const { id } = threads.create('Plans');

    threads.delete(id);

    expect(() => {
      threads.delete(id);
    }).toThrow(NotFoundError);
    expect(() => registry.open(id)).toThrow(NotFoundError);
  });

  it('lets go of a live thread once nobody follows it and it has nothing left to do', async () => {
    // Arrange
    const { agents, registry, threads } = startServer();
    const { id } = threads.create();
    const subscriber = () => undefined;
    registry.open(id).subscribe(subscriber);
    registry.open(id).send('hi');

    // Act and assert: a turn under way keeps it.
    registry.open(id).unsubscribe(subscriber);
    expect(registry.liveCount).toBe(1);
    agents[0]?.emit(turnEnded());
    await vi.waitFor(() => {
      expect(threads.get(id).status).toBe('finished');
    });
    // So does the session, until it is closed.
    expect(registry.liveCount).toBe(1);
  });

  it('lets go of a live thread that was only looked at', () => {
    const { registry, threads } = startServer();
    const { id } = threads.create();
    const subscriber = () => undefined;

    const liveThread = registry.open(id);
    liveThread.subscribe(subscriber);
    liveThread.unsubscribe(subscriber);

    expect(registry.liveCount).toBe(0);
    expect(registry.open(id)).not.toBe(liveThread);
  });
});
