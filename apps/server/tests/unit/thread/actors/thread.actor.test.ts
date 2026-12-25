import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ServerEvent } from '@cortex/protocol';

import type { HarnessEvent } from '../../../../src/harness/harness.interface.ts';
import { INTERRUPT_TIMEOUT_MS } from '../../../../src/thread/thread.constants.ts';
import { turnEnded } from '../../../utils/fake-harness.ts';
import { closeTestDbs, opened, setUp } from '../../../utils/thread-setup.ts';

// Each case drives the thread as the socket commands do, through `ThreadService`, with a fake harness.
describe('thread.actor', () => {
  afterEach(closeTestDbs);
  afterEach(() => {
    vi.useRealTimers();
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

  it('tells of trouble the agent has, without ending its turn or keeping it', async () => {
    const { agents, events, lastEventIs, liveThread, threadId } = setUp();
    liveThread.send('hi');

    agents[0]?.emit({ type: 'trouble', message: 'Reconnecting... 1/5' });
    await lastEventIs('agent_trouble');

    expect(events.at(-1)).toEqual({ type: 'agent_trouble', threadId, message: 'Reconnecting... 1/5' });
    expect(liveThread.status).toBe('working');
    expect(opened(liveThread)).toMatchObject({ isWorking: true, messages: [{ content: 'hi' }] });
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
      { type: 'subscribed', threadId, messages: [], toolCalls: [], isWorking: false, partialReply: null, queuedMessages: [] },
      { type: 'message_added', threadId, message: { role: 'user', content: 'list files' } },
      { type: 'turn_started', threadId },
      { type: 'tool_started', threadId, toolUseId: 't1', toolName: 'bash', nativeToolName: 'Bash', toolInput: { command: 'ls' } },
      { type: 'tool_finished', threadId, toolUseId: 't1', isError: false },
      { type: 'message_delta', threadId, text: 'No' },
      { type: 'message_delta', threadId, text: 'ne.' },
      { type: 'message_added', threadId, message: { role: 'assistant', content: 'None.' } },
      {
        type: 'turn_ended',
        threadId,
        outcome: 'completed',
        durationMs: 1000,
        inputTokens: 1200,
        cachedInputTokens: 900,
        cacheWriteInputTokens: 200,
        outputTokens: 30
      }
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
    void agents[0]?.close();
    await lastEventIs('agent_failed');

    // Act
    liveThread.send('two');
    agents[1]?.emit(turnEnded('stopped'));
    await lastEventIs('turn_ended');

    // Assert
    const [, reply, second] = messagesOf(threadId);
    expect(opened(liveThread)).toMatchObject({
      turns: [
        { outcome: 'completed', seq: (reply?.seq ?? 0) + 1 },
        { outcome: 'stopped', seq: (second?.seq ?? 0) + 1 }
      ]
    });
    expect(daos.threadDao.get({ id: threadId })).toMatchObject({
      inputTokens: 2400,
      cachedInputTokens: 1800,
      cacheWriteInputTokens: 400,
      outputTokens: 60
    });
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
    void agents[0]?.close();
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
    expect(waiting).toMatchObject({ isWorking: true, queuedMessages: [{ content: 'two' }] });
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

  it('keeps what its agent had written of a reply when it dies, before what waited for that reply', async () => {
    const { agents, lastEventIs, liveThread, messagesOf, threadId } = setUp();

    liveThread.send('one');
    liveThread.send('two');
    agents[0]?.emit({ type: 'text_delta', text: 'Half a' });
    await lastEventIs('message_delta');
    void agents[0]?.close();
    await lastEventIs('agent_failed');

    expect(messagesOf(threadId).map(({ content }) => content)).toEqual(['one', 'Half a', 'two']);
    // Also told to who comes later, whom nobody told that it died.
    expect(opened(liveThread)).toMatchObject({ isWorking: false, turns: [{ outcome: 'failed' }] });
  });

  it('reports each time its agent starts working and is done, also by dying', async () => {
    const { agents, lastEventIs, liveThread, statuses } = setUp();

    liveThread.send('one');
    agents[0]?.emit({ type: 'text', text: 'Done.' }, turnEnded());
    await lastEventIs('turn_ended');
    liveThread.send('two');
    void agents[0]?.close();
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
    const { daos, liveThread, threadId } = setUp({ title });

    liveThread.send('hello');

    expect(daos.threadDao.get({ id: threadId })?.title).toBe(title);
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

  describe('with nobody there', () => {
    const setUpAlone = () => setUp({ isAlone: true });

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

    it('has finished while everyone who has it open looks elsewhere, until one of them is back', async () => {
      // Arrange
      const { agents, liveThread, statusIs } = setUpAlone();
      const follower = () => undefined;
      liveThread.subscribe(follower);

      // Act and assert
      liveThread.send('one');
      agents[0]?.emit(turnEnded());
      await statusIs('waiting');

      liveThread.look(follower, false);
      liveThread.send('two');
      agents[0]?.emit(turnEnded());
      await statusIs('finished');
      liveThread.subscribe(() => undefined, false);
      expect(liveThread.status).toBe('finished');

      liveThread.look(follower, true);
      expect(liveThread.status).toBe('waiting');
    });

    it('has finished when its agent dies in a turn, but not between turns', async () => {
      // Arrange
      const { agents, liveThread, statuses, statusIs } = setUpAlone();

      // Act
      liveThread.send('one');
      void agents[0]?.close();
      await statusIs('finished');
      liveThread.send('two');
      agents[1]?.emit(turnEnded());
      await statusIs('finished');
      opened(liveThread);
      const changes = statuses.length;
      void agents[1]?.close();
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
    expect(afterFirst).toMatchObject({ isWorking: true, queuedMessages: [{ content: 'three' }] });
    expect(messagesOf(threadId).map(({ content }) => content)).toEqual(['one', 'First.', 'two', 'Second.', 'three']);
  });

  it('says what waited when the agent dies, though it is gone', async () => {
    // Arrange
    const { agents, lastEventIs, liveThread, messagesOf, threadId } = setUp();
    liveThread.send('one');
    liveThread.send('two');

    // Act
    void agents[0]?.close();
    await lastEventIs('agent_failed');

    // Assert
    expect(messagesOf(threadId).map(({ content }) => content)).toEqual(['one', 'two']);
  });

  it.each<[HarnessEvent, ServerEvent['type'][]]>([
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

  it('does not take a tool that finishes after its turn for a new turn, which nothing would end', async () => {
    // Arrange
    const { agents, lastEventIs, liveThread } = setUp();
    liveThread.send('one');
    agents[0]?.emit(turnEnded());
    await lastEventIs('turn_ended');

    // Act
    agents[0]?.emit({ type: 'tool_finished', toolUseId: 't1', isError: false });
    await lastEventIs('tool_finished');
    const status = liveThread.status;
    liveThread.send('two');

    // Assert
    expect(status).toBe('waiting');
    expect(agents[0]?.sent).toEqual(['one', 'two']);
  });

  it('says so when the agent cannot be stopped', async () => {
    // Arrange
    const { agents, threadId, events, lastEventIs, liveThread } = setUp();
    liveThread.send('one');
    // A stop is asked of the agent once its turn has begun.
    agents[0]?.emit({ type: 'text_delta', text: 'Thinking' });
    await lastEventIs('message_delta');
    const agent = agents[0];
    if (agent) {
      agent.interrupt = () => Promise.reject(new Error('no answer'));
    }

    // Act
    await liveThread.stop();

    // Assert
    expect(events.at(-1)).toEqual({ type: 'agent_failed', threadId, message: 'The agent could not be stopped' });
  });

  it('ends an agent that does not stop in time, keeps what it wrote, and starts another with the next message', async () => {
    // Arrange
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { agents, events, lastEventIs, liveThread, messagesOf, threadId } = setUp();
    liveThread.send('one');
    agents[0]?.emit({ type: 'text_delta', text: 'Half a' });
    await lastEventIs('message_delta');
    await liveThread.stop();

    // Act
    vi.advanceTimersByTime(INTERRUPT_TIMEOUT_MS - 1);
    const isClosedBefore = agents[0]?.isClosed;
    vi.advanceTimersByTime(1);
    const isWorking = opened(liveThread);
    liveThread.send('two');

    // Assert
    expect(isClosedBefore).toBe(false);
    expect(agents[0]?.isClosed).toBe(true);
    expect(events).toContainEqual({
      type: 'agent_failed',
      threadId,
      message: 'The agent did not stop in time, so it was ended. Your next message starts it again.'
    });
    expect(isWorking).toMatchObject({ isWorking: false });
    expect(messagesOf(threadId).map(({ content }) => content)).toEqual(['one', 'Half a', 'two']);
    expect(agents[1]?.sent).toEqual(['two']);
  });

  it('says so when the agent dies, and starts another with the next message', async () => {
    // Arrange
    const { agents, lastEventIs, liveThread } = setUp();
    liveThread.send('one');

    // Act
    void agents[0]?.close();
    await lastEventIs('agent_failed');
    liveThread.send('two');

    // Assert
    expect(agents[1]?.sent).toEqual(['two']);
  });

  it('says so when the agent cannot start', () => {
    const { threadId, events, liveThread } = setUp({
      start: () => {
        throw new Error('no binary');
      }
    });

    liveThread.send('hi');

    expect(events.at(-1)).toEqual({ type: 'agent_failed', threadId, message: 'The agent could not be started' });
  });

  it('tells who follows the thread that it was deleted, and stops its agent', () => {
    // Arrange
    const { agents, threadId, events, liveThread } = setUp();
    liveThread.send('one');

    // Act
    liveThread.delete();

    // Assert
    expect(events.at(-1)).toEqual({ type: 'thread_deleted', threadId });
    expect(agents[0]?.isClosed).toBe(true);
  });
});
