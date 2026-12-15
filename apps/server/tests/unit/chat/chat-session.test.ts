import { describe, expect, it, vi } from 'vitest';

import type { ServerEvent } from '@agent-chat/shared';

import { ChatSession } from '../../../src/chat/chat-session.ts';
import { ChatStore } from '../../../src/chat/chat-store.ts';
import type { StartAgent } from '../../../src/models/agent.model.ts';
import { fakeStarter } from '../../utils/fake-agent.ts';

function setUp(start?: StartAgent) {
  const store = new ChatStore();
  const chat = store.createChat();
  const { agents, startAgent } = fakeStarter();
  const session = new ChatSession(chat.id, store, start ?? startAgent);
  const events: ServerEvent[] = [];
  session.subscribe((event) => events.push(event));
  return { agents, chatId: chat.id, events, session, store };
}

describe('chat-session', () => {
  it('starts no agent until the first message', () => {
    const { agents, session } = setUp();
    expect(agents).toHaveLength(0);

    session.send('hi');

    expect(agents[0]?.sent).toEqual(['hi']);
  });

  it('passes every message to the same agent, also while it is working', () => {
    const { agents, session } = setUp();

    session.send('one');
    session.send('two');

    expect(agents).toHaveLength(1);
    expect(agents[0]?.sent).toEqual(['one', 'two']);
  });

  it('sends what the agent does, and keeps only what was said', async () => {
    // Arrange
    const { agents, chatId, events, session, store } = setUp();
    session.send('list files');

    // Act
    agents[0]?.emit(
      { type: 'tool_use', toolName: 'Bash', toolInput: { command: 'ls' } },
      { type: 'text', text: 'None.' },
      { type: 'result', success: true }
    );
    await vi.waitFor(() => {
      expect(events.at(-1)?.type).toBe('result');
    });

    // Assert
    expect(events).toEqual([
      { type: 'history', chatId, messages: [] },
      { type: 'user_message', chatId, content: 'list files' },
      { type: 'tool_use', chatId, toolName: 'Bash', toolInput: { command: 'ls' } },
      { type: 'assistant_message', chatId, content: 'None.' },
      { type: 'result', chatId, success: true }
    ]);
    expect(store.getMessages(chatId)).toMatchObject([
      { role: 'user', content: 'list files' },
      { role: 'assistant', content: 'None.' }
    ]);
  });

  it('says so when the agent dies, and starts another with the next message', async () => {
    // Arrange
    const { agents, chatId, events, session } = setUp();
    session.send('one');

    // Act
    agents[0]?.close();
    await vi.waitFor(() => {
      expect(events.at(-1)).toMatchObject({ type: 'error', chatId });
    });
    session.send('two');

    // Assert
    expect(agents[1]?.sent).toEqual(['two']);
  });

  it('says so when the agent cannot start', () => {
    const { chatId, events, session } = setUp(() => {
      throw new Error('no binary');
    });

    session.send('hi');

    expect(events.at(-1)).toEqual({ type: 'error', chatId, error: 'The agent could not be started' });
  });
});
