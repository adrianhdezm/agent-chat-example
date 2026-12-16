import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ServerEvent } from '@agent-chat/protocol';

import type { AgentEvent, AgentHarness } from '../../../src/models/agent.model.ts';
import { IDLE_SESSION_MS, LiveThread } from '../../../src/real-time/live-thread.ts';
import { fakeHarness, sessionResumable, turnEnded } from '../../utils/fake-agent.ts';
import { type TestDb, createTestDb, seedThread } from '../../utils/test-db.ts';

/** The databases of the test that is running, closed after it. */
const databases: TestDb[] = [];

function testDb(): TestDb {
  const daos = createTestDb();
  databases.push(daos);
  return daos;
}

function setUp(start?: AgentHarness['start']) {
  const daos = testDb();
  const thread = seedThread(daos);
  const { agents, harness } = fakeHarness();
  const statuses: string[] = [];
  const liveThread = new LiveThread(thread.id, daos, start ? { ...harness, start } : harness, () => statuses.push(liveThread.status));
  const events: ServerEvent[] = [];
  liveThread.subscribe((event) => events.push(event));
  const lastEventIs = (type: ServerEvent['type']) =>
    vi.waitFor(() => {
      expect(events.at(-1)?.type).toBe(type);
    });
  const messagesOf = (threadId: string) => daos.threadMessageDao.listByThread({ threadId });
  return { agents, daos, threadId: thread.id, events, lastEventIs, liveThread, messagesOf, statuses };
}

/** What a client that opens the thread now is told. */
function opened(liveThread: LiveThread): ServerEvent | undefined {
  const events: ServerEvent[] = [];
  const subscriber = (event: ServerEvent): void => {
    events.push(event);
  };
  liveThread.subscribe(subscriber);
  liveThread.unsubscribe(subscriber);
  return events[0];
}

describe('live-thread', () => {
  afterEach(() => {
    for (const daos of databases.splice(0)) {
      daos.close();
    }
  });

  it('starts no agent until the first message', () => {
    const { agents, liveThread } = setUp();
    expect(agents).toHaveLength(0);

    liveThread.send('hi');

    expect(agents[0]?.sent).toEqual(['hi']);
  });

  it('passes every message to the same agent', async () => {
    const { agents, lastEventIs, liveThread } = setUp();

    liveThread.send('one');
    agents[0]?.emit(turnEnded());
    await lastEventIs('turn_ended');
    liveThread.send('two');

    expect(agents).toHaveLength(1);
    expect(agents[0]?.sent).toEqual(['one', 'two']);
  });

  it('sends what the agent does, and keeps only what was said', async () => {
    // Arrange
    const { agents, threadId, events, lastEventIs, liveThread, messagesOf } = setUp();
    liveThread.send('list files');

    // Act
    agents[0]?.emit(
      { type: 'tool_started', toolUseId: 't1', toolName: 'bash', nativeToolName: 'Bash', toolInput: { command: 'ls' } },
      { type: 'tool_finished', toolUseId: 't1', isError: false },
      { type: 'text_delta', text: 'No' },
      { type: 'text_delta', text: 'ne.' },
      { type: 'text', text: 'None.' },
      turnEnded()
    );
    await lastEventIs('turn_ended');

    // Assert, without the ids and times the messages are saved with
    expect(events).toMatchObject([
      { type: 'subscribed', threadId, messages: [], isWorking: false, partialReply: null, queuedMessages: [] },
      { type: 'message_added', threadId, message: { role: 'user', content: 'list files' } },
      { type: 'turn_started', threadId },
      { type: 'tool_started', threadId, toolUseId: 't1', toolName: 'bash', nativeToolName: 'Bash', toolInput: { command: 'ls' } },
      { type: 'tool_finished', threadId, toolUseId: 't1', isError: false },
      { type: 'message_delta', threadId, text: 'No' },
      { type: 'message_delta', threadId, text: 'ne.' },
      { type: 'message_added', threadId, message: { role: 'assistant', content: 'None.' } },
      { type: 'turn_ended', threadId, outcome: 'completed', durationMs: 1000, inputTokens: 1200, cachedInputTokens: 900, outputTokens: 30 }
    ]);
    expect(messagesOf(threadId)).toMatchObject([
      { role: 'user', content: 'list files' },
      { role: 'assistant', content: 'None.' }
    ]);
  });

  it('gives the turns so far to who opens the thread, also after the agent that took them died', async () => {
    // Arrange
    const { agents, daos, lastEventIs, liveThread, messagesOf, threadId } = setUp();
    liveThread.send('one');
    agents[0]?.emit({ type: 'text', text: 'Done.' }, turnEnded());
    await lastEventIs('turn_ended');
    agents[0]?.close();
    await lastEventIs('agent_failed');

    // Act
    liveThread.send('two');
    agents[1]?.emit(turnEnded('stopped'));
    await lastEventIs('turn_ended');

    // Assert
    const [, reply, second] = messagesOf(threadId);
    expect(opened(liveThread)).toMatchObject({
      turns: [
        { outcome: 'completed', lastMessageId: reply?.id },
        { outcome: 'stopped', lastMessageId: second?.id }
      ]
    });
    expect(daos.threadDao.get({ id: threadId })).toMatchObject({ inputTokens: 2400, cachedInputTokens: 1800, outputTokens: 60 });
  });

  it('tells who opens the thread whether the agent is working', async () => {
    // Arrange
    const { agents, lastEventIs, liveThread } = setUp();
    const isWorking = (): boolean | undefined => {
      const event = opened(liveThread);
      return event?.type === 'subscribed' ? event.isWorking : undefined;
    };

    // Act
    const before = isWorking();
    liveThread.send('one');
    const asked = isWorking();
    agents[0]?.emit(turnEnded());
    await lastEventIs('turn_ended');
    const answered = isWorking();
    liveThread.send('two');
    agents[0]?.close();
    await lastEventIs('agent_failed');
    const dead = isWorking();

    // Assert
    expect({ before, asked, answered, dead }).toEqual({ before: false, asked: true, answered: false, dead: false });
  });

  it('says a message sent while the agent works once its turn starts, after the reply to the one before', async () => {
    // Arrange
    const { agents, events, lastEventIs, liveThread, messagesOf, threadId } = setUp();
    liveThread.send('one');

    // Act
    liveThread.send('two');
    const waiting = opened(liveThread);
    const sentMidTurn = [...(agents[0]?.sent ?? [])];
    agents[0]?.emit({ type: 'text', text: 'Done.' }, turnEnded());
    await lastEventIs('turn_started');

    // Assert
    expect(sentMidTurn).toEqual(['one']);
    expect(agents[0]?.sent).toEqual(['one', 'two']);
    expect(waiting).toMatchObject({ isWorking: true, queuedMessages: ['two'] });
    expect(events.slice(1).map(({ type }) => type)).toEqual([
      'message_added',
      'turn_started',
      'message_queued',
      'message_added',
      'turn_ended',
      'message_added',
      'turn_started'
    ]);
    expect(messagesOf(threadId).map(({ content }) => content)).toEqual(['one', 'Done.', 'two']);
    expect(opened(liveThread)).toMatchObject({ isWorking: true, queuedMessages: [] });
  });

  it('reports each time its agent starts working and is done, also by dying', async () => {
    const { agents, lastEventIs, liveThread, statuses } = setUp();

    liveThread.send('one');
    agents[0]?.emit({ type: 'text', text: 'Done.' }, turnEnded());
    await lastEventIs('turn_ended');
    liveThread.send('two');
    agents[0]?.close();
    await lastEventIs('agent_failed');

    expect(statuses).toEqual(['working', 'waiting', 'working', 'waiting']);
  });

  it('titles an untitled thread from its first message, shortened, and only once', async () => {
    // Arrange
    const { agents, daos, lastEventIs, liveThread, threadId } = setUp();

    // Act
    liveThread.send('x'.repeat(60));
    agents[0]?.emit(turnEnded());
    await lastEventIs('turn_ended');
    liveThread.send('second');

    // Assert
    expect(daos.threadDao.get({ id: threadId })?.title).toBe(`${'x'.repeat(50)}...`);
  });

  it.each(['Plans', 'New Thread'])('keeps the title "%s" when it was given', (title) => {
    const daos = testDb();
    const { harness } = fakeHarness();
    const thread = seedThread(daos, title);
    const liveThread = new LiveThread(thread.id, daos, harness, () => undefined);

    liveThread.send('hello');

    expect(daos.threadDao.get(thread)?.title).toBe(title);
  });

  it('marks a turn under way until it ends, so that a restart can tell', async () => {
    const { agents, daos, lastEventIs, liveThread, threadId } = setUp();
    const startedAt = () => daos.threadDao.get({ id: threadId })?.activeTurnStartedAt;

    liveThread.send('hi');
    expect(startedAt()).toBeInstanceOf(Date);
    agents[0]?.emit(turnEnded());
    await lastEventIs('turn_ended');

    expect(startedAt()).toBeNull();
  });

  describe('its session', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('is saved as soon as the agent says what continues it, and goes to no client', async () => {
      const { agents, daos, events, liveThread, threadId } = setUp();

      liveThread.send('hi');
      agents[0]?.emit(sessionResumable('s1'), { type: 'turn_started' });
      await vi.waitFor(() => {
        expect(daos.threadSessionDao.get({ threadId })).toMatchObject({ harness: 'claude', resumeState: { sessionId: 's1' } });
      });

      expect(JSON.stringify(events)).not.toContain('s1');
    });

    it('is continued by the next agent when the one before died', async () => {
      // Arrange
      const { agents, lastEventIs, liveThread } = setUp();
      liveThread.send('one');
      agents[0]?.emit(sessionResumable('s1'), turnEnded());
      await lastEventIs('turn_ended');

      // Act
      agents[0]?.close();
      await lastEventIs('agent_failed');
      liveThread.send('two');

      // Assert
      expect(agents[0]?.resumedFrom).toBeUndefined();
      expect(agents[1]?.resumedFrom).toEqual({ harness: 'claude', data: { sessionId: 's1' } });
      expect(agents[1]?.sent).toEqual(['two']);
    });

    it('is closed once it sits idle, without a word to the clients, and continued by the next message', async () => {
      // Arrange
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const { agents, events, lastEventIs, liveThread } = setUp();
      liveThread.send('one');
      agents[0]?.emit(sessionResumable('s1'), turnEnded());
      await lastEventIs('turn_ended');
      const eventCount = events.length;

      // Act
      vi.advanceTimersByTime(IDLE_SESSION_MS);
      await vi.waitFor(() => {
        expect(agents[0]?.isClosed).toBe(true);
      });
      liveThread.send('two');

      // Assert
      expect(events.slice(eventCount).map(({ type }) => type)).toEqual(['message_added', 'turn_started']);
      expect(agents[1]?.resumedFrom).toEqual({ harness: 'claude', data: { sessionId: 's1' } });
    });

    it('stays open while the agent works, however long', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const { agents, liveThread } = setUp();

      liveThread.send('one');
      vi.advanceTimersByTime(IDLE_SESSION_MS * 2);

      expect(agents[0]?.isClosed).toBe(false);
    });

    it('is forgotten when it cannot be continued, which the clients are told while the agent goes on', async () => {
      // Arrange
      const { agents, daos, lastEventIs, liveThread, threadId } = setUp();
      daos.threadSessionDao.save({ threadId, harness: 'claude', resumeState: { sessionId: 'gone' } });

      // Act
      liveThread.send('hi');
      agents[0]?.emit({ type: 'session_reset' });
      await lastEventIs('agent_reset');

      // Assert
      expect(agents[0]?.resumedFrom).toEqual({ harness: 'claude', data: { sessionId: 'gone' } });
      expect(daos.threadSessionDao.get({ threadId })).toBeNull();
      expect(liveThread.status).toBe('working');
    });
  });

  describe('with nobody there', () => {
    function setUpAlone() {
      const daos = testDb();
      const { agents, harness } = fakeHarness();
      const statuses: string[] = [];
      const liveThread = new LiveThread(seedThread(daos).id, daos, harness, () => statuses.push(liveThread.status));
      const statusIs = (status: string) =>
        vi.waitFor(() => {
          expect(liveThread.status).toBe(status);
        });
      return { agents, liveThread, statuses, statusIs };
    }

    it('has finished once its agent is done with all it was sent, until someone opens it', async () => {
      // Arrange
      const { agents, liveThread, statuses, statusIs } = setUpAlone();
      liveThread.send('one');
      liveThread.send('two');

      // Act
      agents[0]?.emit(turnEnded());
      await vi.waitFor(() => {
        expect(agents[0]?.sent).toEqual(['one', 'two']);
      });
      const betweenTurns = liveThread.status;
      agents[0]?.emit(turnEnded());
      await statusIs('finished');
      opened(liveThread);
      opened(liveThread);

      // Assert
      expect(betweenTurns).toBe('working');
      expect(statuses.slice(-2)).toEqual(['finished', 'waiting']);
    });

    it('has finished when its agent dies in a turn, but not between turns', async () => {
      // Arrange
      const { agents, liveThread, statuses, statusIs } = setUpAlone();

      // Act
      liveThread.send('one');
      agents[0]?.close();
      await statusIs('finished');
      liveThread.send('two');
      agents[1]?.emit(turnEnded());
      await statusIs('finished');
      opened(liveThread);
      const changes = statuses.length;
      agents[1]?.close();
      await vi.waitFor(() => {
        expect(statuses).toHaveLength(changes + 1);
      });

      // Assert
      expect(liveThread.status).toBe('waiting');
    });
  });

  it('gives each message that waited a turn of its own', async () => {
    // Arrange
    const { agents, liveThread, messagesOf, threadId } = setUp();
    liveThread.send('one');
    liveThread.send('two');
    liveThread.send('three');

    // Act
    agents[0]?.emit({ type: 'text', text: 'First.' }, turnEnded());
    await vi.waitFor(() => {
      expect(agents[0]?.sent).toEqual(['one', 'two']);
    });
    const afterFirst = opened(liveThread);
    agents[0]?.emit({ type: 'turn_started' }, { type: 'text', text: 'Second.' }, turnEnded());
    await vi.waitFor(() => {
      expect(agents[0]?.sent).toEqual(['one', 'two', 'three']);
    });

    // Assert
    expect(afterFirst).toMatchObject({ isWorking: true, queuedMessages: ['three'] });
    expect(messagesOf(threadId).map(({ content }) => content)).toEqual(['one', 'First.', 'two', 'Second.', 'three']);
  });

  it('says what waited when the agent dies, though it is gone', async () => {
    // Arrange
    const { agents, lastEventIs, liveThread, messagesOf, threadId } = setUp();
    liveThread.send('one');
    liveThread.send('two');

    // Act
    agents[0]?.close();
    await lastEventIs('agent_failed');

    // Assert
    expect(messagesOf(threadId).map(({ content }) => content)).toEqual(['one', 'two']);
  });

  it.each<[AgentEvent, ServerEvent['type'][]]>([
    [{ type: 'turn_started' }, ['turn_started']],
    [{ type: 'text', text: 'Also...' }, ['turn_started', 'message_added']]
  ])('starts a turn the agent began unasked, from %o', async (event, expected) => {
    // Arrange
    const { agents, events, lastEventIs, liveThread } = setUp();
    liveThread.send('one');
    agents[0]?.emit(turnEnded());
    await lastEventIs('turn_ended');

    // Act
    const before = events.length;
    agents[0]?.emit(event);

    // Assert
    await vi.waitFor(() => {
      expect(events.slice(before).map(({ type }) => type)).toEqual(expected);
    });
  });

  it('holds back a reply until it has more than blank space, and gives it to who opens the thread mid-reply', async () => {
    // Arrange
    const { agents, threadId, events, lastEventIs, liveThread } = setUp();
    liveThread.send('one');

    // Act
    agents[0]?.emit({ type: 'text_delta', text: '\n' });
    agents[0]?.emit({ type: 'text_delta', text: 'Hel' }, { type: 'text_delta', text: 'lo' });
    await vi.waitFor(() => {
      expect(events.filter(({ type }) => type === 'message_delta')).toHaveLength(2);
    });
    const midReply = opened(liveThread);
    agents[0]?.emit({ type: 'text', text: '\nHello' });
    await lastEventIs('message_added');

    // Assert
    expect(events.filter(({ type }) => type === 'message_delta')).toEqual([
      { type: 'message_delta', threadId, text: '\nHel' },
      { type: 'message_delta', threadId, text: 'lo' }
    ]);
    expect(midReply).toMatchObject({ partialReply: '\nHello' });
    expect(opened(liveThread)).toMatchObject({ partialReply: null });
  });

  it('stops the agent only while it is working', async () => {
    // Arrange
    const { agents, lastEventIs, liveThread } = setUp();
    await liveThread.stop();
    liveThread.send('one');

    // Act
    await liveThread.stop();
    agents[0]?.emit({ type: 'text', text: 'As far as I' }, turnEnded('stopped'));
    await lastEventIs('turn_ended');
    await liveThread.stop();

    // Assert
    expect(agents[0]?.interrupts).toBe(1);
    expect(agents[0]?.isClosed).toBe(false);
  });

  it('does not call a tool that was stopped failed, and does again in the next turn', async () => {
    // Arrange
    const { agents, events, lastEventIs, liveThread, threadId } = setUp();
    liveThread.send('one');
    liveThread.send('two');

    // Act
    await liveThread.stop();
    agents[0]?.emit({ type: 'tool_finished', toolUseId: 't1', isError: true }, turnEnded('stopped'));
    agents[0]?.emit({ type: 'tool_finished', toolUseId: 't2', isError: true });
    await lastEventIs('tool_finished');

    // Assert
    expect(events.filter(({ type }) => type === 'tool_finished')).toEqual([
      { type: 'tool_finished', threadId, toolUseId: 't2', isError: true }
    ]);
  });

  it('says so when the agent cannot be stopped', async () => {
    // Arrange
    const { agents, threadId, events, liveThread } = setUp();
    liveThread.send('one');
    const agent = agents[0];
    if (agent) {
      agent.interrupt = () => Promise.reject(new Error('no answer'));
    }

    // Act
    await liveThread.stop();

    // Assert
    expect(events.at(-1)).toEqual({ type: 'agent_failed', threadId, message: 'The agent could not be stopped' });
  });

  it('says so when the agent dies, and starts another with the next message', async () => {
    // Arrange
    const { agents, lastEventIs, liveThread } = setUp();
    liveThread.send('one');

    // Act
    agents[0]?.close();
    await lastEventIs('agent_failed');
    liveThread.send('two');

    // Assert
    expect(agents[1]?.sent).toEqual(['two']);
  });

  it('says so when the agent cannot start', () => {
    const { threadId, events, liveThread } = setUp(() => {
      throw new Error('no binary');
    });

    liveThread.send('hi');

    expect(events.at(-1)).toEqual({ type: 'agent_failed', threadId, message: 'The agent could not be started' });
  });

  it('tells who follows the thread that it was deleted, and stops its agent', () => {
    // Arrange
    const { agents, threadId, events, liveThread } = setUp();
    liveThread.send('one');

    // Act
    liveThread.closeAsDeleted();

    // Assert
    expect(events.at(-1)).toEqual({ type: 'thread_deleted', threadId });
    expect(agents[0]?.isClosed).toBe(true);
  });
});
