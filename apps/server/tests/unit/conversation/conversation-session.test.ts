import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ServerEvent } from '@agent-chat/shared';

import { ConversationSession } from '../../../src/conversation/conversation-session.ts';
import { ConversationStore } from '../../../src/conversation/conversation-store.ts';
import { fakeStarter } from '../../utils/fake-agent.ts';

function setUp() {
  const store = new ConversationStore();
  const conversation = store.createConversation();
  const { agents, startAgent } = fakeStarter();
  const session = new ConversationSession(conversation.id, store, startAgent);
  const events: ServerEvent[] = [];
  session.subscribe((event) => events.push(event));
  return { agents, conversationId: conversation.id, events, session, store };
}

describe('conversation-session', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts no agent until the first message', () => {
    const { agents, session } = setUp();
    expect(agents).toHaveLength(0);

    session.send('hi');

    expect(agents[0]?.sent).toEqual(['hi']);
  });

  it('refuses a message while the agent is working', () => {
    const { agents, conversationId, session, store } = setUp();
    session.send('one');

    expect(session.send('two')).toBe(false);

    expect(agents[0]?.sent).toEqual(['one']);
    expect(store.getMessages(conversationId)).toHaveLength(1);
  });

  it('keeps one agent across turns', async () => {
    // Arrange
    const { agents, events, session } = setUp();
    session.send('one');
    agents[0]?.emit({ type: 'turn_end', sessionId: 'sdk-1', error: null });
    await vi.waitFor(() => {
      expect(events.at(-1)?.type).toBe('result');
    });

    // Act
    session.send('two');

    // Assert
    expect(agents).toHaveLength(1);
    expect(agents[0]?.sent).toEqual(['one', 'two']);
  });

  it('counts as working while the agent reports on a background command by itself', async () => {
    // Arrange
    const { agents, events, session } = setUp();
    session.send('run it in the background');
    agents[0]?.emit({ type: 'turn_end', sessionId: 'sdk-1', error: null });

    // Act
    agents[0]?.emit({ type: 'text', text: 'It finished.' });
    await vi.waitFor(() => {
      expect(events.at(-1)).toMatchObject({ type: 'message', message: { role: 'assistant' } });
    });

    // Assert
    expect(session.send('thanks')).toBe(false);
  });

  it('ends the turn when the agent dies, and resumes its session with the next message', async () => {
    // Arrange
    const { agents, conversationId, events, session } = setUp();
    session.send('one');
    agents[0]?.emit({ type: 'turn_end', sessionId: 'sdk-1', error: null });
    await vi.waitFor(() => {
      expect(events.at(-1)).toEqual({ type: 'result', conversationId, error: null });
    });
    session.send('two');

    // Act
    agents[0]?.close();
    await vi.waitFor(() => {
      expect(events.at(-1)).toEqual({
        type: 'result',
        conversationId,
        error: 'The agent stopped unexpectedly. Send your message again to continue.'
      });
    });
    session.send('three');

    // Assert
    expect(agents[1]?.resume).toBe('sdk-1');
    expect(agents[1]?.sent).toEqual(['three']);
  });

  it('ends the turn when the agent cannot start', () => {
    // Arrange
    const store = new ConversationStore();
    const { id } = store.createConversation();
    const events: ServerEvent[] = [];
    const session = new ConversationSession(id, store, () => {
      throw new Error('no binary');
    });
    session.subscribe((event) => events.push(event));

    // Act
    session.send('hi');

    // Assert
    expect(events.at(-1)).toEqual({ type: 'result', conversationId: id, error: 'The agent could not be started' });
  });

  describe('a reply as it is written', () => {
    const delta = (text: string) => ({ type: 'text_delta', delta: text }) as const;

    it('adds a message with the first words, sends each piece after, and ends with the whole text', async () => {
      // Arrange
      const { agents, conversationId, events, session, store } = setUp();
      session.send('hi');

      // Act
      agents[0]?.emit({ type: 'text_start' }, delta('\n'), delta('Hel'), delta('lo'), { type: 'text', text: 'Hello' });
      await vi.waitFor(() => {
        expect(events.at(-1)?.type).toBe('message_updated');
      });

      // Assert
      const messageId = store.getMessages(conversationId)[1]?.id;
      expect(events.slice(-3)).toEqual([
        {
          type: 'message',
          conversationId,
          message: expect.objectContaining({ id: messageId, role: 'assistant', content: '\nHel' }) as unknown
        },
        { type: 'text_delta', conversationId, messageId, delta: 'lo' },
        { type: 'message_updated', conversationId, message: expect.objectContaining({ id: messageId, content: 'Hello' }) as unknown }
      ]);
    });

    it('gives whoever joins midway the text so far', async () => {
      // Arrange
      const { agents, conversationId, events, session } = setUp();
      session.send('hi');
      agents[0]?.emit({ type: 'text_start' }, delta('Hel'), delta('lo'));
      await vi.waitFor(() => {
        expect(events.at(-1)?.type).toBe('text_delta');
      });

      // Act
      const joined: ServerEvent[] = [];
      session.subscribe((event) => joined.push(event));

      // Assert
      expect(joined).toMatchObject([{ type: 'history', conversationId, isRunning: true, messages: [{}, { content: 'Hello' }] }]);
    });

    it('replaces the words of an attempt the model gave up on', async () => {
      // Arrange
      const { agents, conversationId, events, session, store } = setUp();
      session.send('hi');

      // Act
      agents[0]?.emit({ type: 'text_start' }, delta('Half a'), { type: 'text_start' }, delta('Who'), delta('le'));
      await vi.waitFor(() => {
        expect(events.at(-1)).toMatchObject({ type: 'text_delta', delta: 'le' });
      });

      // Assert
      expect(store.getMessages(conversationId).slice(1)).toMatchObject([{ content: 'Whole' }]);
    });

    it('starts a new message for the words after a tool call', async () => {
      // Arrange
      const { agents, conversationId, session, store } = setUp();
      session.send('hi');

      // Act
      agents[0]?.emit(
        ...[{ type: 'text_start' } as const, delta('Looking.'), { type: 'text', text: 'Looking.' } as const],
        { type: 'tool_start', toolUseId: 't1', toolName: 'Bash', toolInput: {} },
        ...[{ type: 'text_start' } as const, delta('Found it.')]
      );

      // Assert
      await vi.waitFor(() => {
        expect(store.getMessages(conversationId).slice(1)).toMatchObject([
          { content: 'Looking.' },
          { role: 'tool_use' },
          { content: 'Found it.' }
        ]);
      });
    });
  });

  describe('stop', () => {
    const toolStart = { type: 'tool_start', toolUseId: 't1', toolName: 'Bash', toolInput: { command: 'make' } } as const;

    it('ends the turn without an error and marks the command it cut off as stopped', async () => {
      // Arrange
      const { agents, conversationId, events, session, store } = setUp();
      session.send('build');
      agents[0]?.emit(toolStart);
      await vi.waitFor(() => {
        expect(store.getMessages(conversationId)).toHaveLength(2);
      });

      // Act
      session.stop();
      agents[0]?.emit(
        { type: 'tool_end', toolUseId: 't1', status: 'failed', output: 'The user does not want to proceed' },
        { type: 'turn_end', sessionId: 'sdk-1', error: null }
      );

      // Assert
      await vi.waitFor(() => {
        expect(events.at(-1)).toEqual({ type: 'result', conversationId, error: null });
      });
      expect(store.getMessages(conversationId)[1]).toMatchObject({ status: 'stopped', output: null });
      expect(session.send('next')).toBe(true);
    });

    it('reaches a background command after the turn has ended', async () => {
      // Arrange
      const { agents, events, session } = setUp();
      session.send('serve');
      agents[0]?.emit(toolStart, { type: 'turn_end', sessionId: 'sdk-1', error: null });
      await vi.waitFor(() => {
        expect(events.at(-1)?.type).toBe('result');
      });

      // Act
      session.stop();

      // Assert
      expect(agents[0]?.stopCount).toBe(1);
      agents[0]?.emit({ type: 'tool_end', toolUseId: 't1', status: 'stopped', output: null });
      await vi.waitFor(() => {
        expect(events.at(-1)).toMatchObject({ type: 'message_updated', message: { status: 'stopped' } });
      });
    });

    it('does nothing when nothing runs', async () => {
      const { agents, events, session } = setUp();
      session.send('hi');
      agents[0]?.emit({ type: 'turn_end', sessionId: 'sdk-1', error: null });
      await vi.waitFor(() => {
        expect(events.at(-1)?.type).toBe('result');
      });

      session.stop();

      expect(agents[0]?.stopCount).toBe(0);
    });

    it('ends an agent that does not settle, without calling it a failure, and resumes with the next message', async () => {
      // Arrange
      vi.useFakeTimers();
      const { agents, conversationId, events, session } = setUp();
      session.send('one');
      agents[0]?.emit({ type: 'turn_end', sessionId: 'sdk-1', error: null });
      await vi.advanceTimersByTimeAsync(0);
      session.send('two');
      agents[0]?.emit(toolStart);
      await vi.advanceTimersByTimeAsync(0);

      // Act
      session.stop();
      expect(session.send('too early')).toBe(false);
      await vi.advanceTimersByTimeAsync(5000);

      // Assert
      expect(agents[0]?.isClosed).toBe(true);
      expect(events.at(-2)).toMatchObject({ type: 'message_updated', message: { status: 'stopped' } });
      expect(events.at(-1)).toEqual({ type: 'result', conversationId, error: null });
      expect(session.send('three')).toBe(true);
      expect(agents[1]?.resume).toBe('sdk-1');
    });
  });
});
