import { describe, expect, it } from 'vitest';

import type { ServerEvent } from '@agent-chat/shared';

import {
  type Conversation,
  type SpokenMessage,
  type ToolUse,
  conversationReducer,
  groupToolUses,
  noConversation
} from '~/lib/conversation';

const message: SpokenMessage = { role: 'assistant', content: 'hi' };
const open: Conversation = { ...noConversation, threadId: 'a' };

function receive(state: Conversation, ...events: ServerEvent[]): Conversation {
  return events.reduce((current, event) => conversationReducer(current, { type: 'receive', event }), state);
}

describe('conversation', () => {
  it('shows nothing of the previous thread once another is opened', () => {
    const state = conversationReducer({ ...open, messages: [message], isLoading: true, error: 'x' }, { type: 'open', threadId: 'b' });

    expect(state).toEqual({ threadId: 'b', messages: [], isLoading: false, error: null });
  });

  it('ignores an event of another thread', () => {
    expect(receive(open, { type: 'assistant_message', threadId: 'b', content: 'hi' })).toEqual(open);
  });

  it('replaces its messages with the history, so a reconnect repeats nothing', () => {
    const stored = { ...message, id: 'm1', threadId: 'a', timestamp: '2026-01-01T00:00:00Z' };

    const state = receive({ ...open, messages: [message], isLoading: true }, { type: 'history', threadId: 'a', messages: [stored] });

    expect(state).toEqual({ ...open, messages: [stored] });
  });

  it('adds what happens in order, loading until the agent answers', () => {
    // Act
    const asked = receive(open, { type: 'user_message', threadId: 'a', content: 'list files' });
    const working = receive(asked, { type: 'tool_use', threadId: 'a', toolName: 'Bash', toolInput: { command: 'ls' } });
    const answered = receive(working, { type: 'assistant_message', threadId: 'a', content: 'None.' });

    // Assert
    expect([asked.isLoading, working.isLoading, answered.isLoading]).toEqual([true, true, false]);
    expect(answered.messages).toEqual([
      { role: 'user', content: 'list files' },
      { role: 'tool_use', toolName: 'Bash', toolInput: { command: 'ls' } },
      { role: 'assistant', content: 'None.' }
    ]);
  });

  it.each<[string, ServerEvent, string | null]>([
    ['a finished turn', { type: 'result', threadId: 'a', success: true }, null],
    ['a failed turn', { type: 'result', threadId: 'a', success: false }, 'The agent stopped before it was done'],
    ['an error', { type: 'error', threadId: 'a', error: 'No agent' }, 'No agent'],
    ['an error about no thread in particular', { type: 'error', threadId: null, error: 'Invalid message' }, 'Invalid message']
  ])('stops loading after %s, with the reason if there is one', (_case, event, error) => {
    expect(receive({ ...open, isLoading: true }, event)).toEqual({ ...open, error });
  });

  it('groups the tool calls between two messages, in order', () => {
    const toolUse = (toolName: string): ToolUse => ({ role: 'tool_use', toolName, toolInput: {} });

    const blocks = groupToolUses([toolUse('Glob'), toolUse('Read'), message, toolUse('Edit')]);

    expect(blocks).toEqual([
      { role: 'tool_uses', toolUses: [toolUse('Glob'), toolUse('Read')] },
      message,
      { role: 'tool_uses', toolUses: [toolUse('Edit')] }
    ]);
  });
});
