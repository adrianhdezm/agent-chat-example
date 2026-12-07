import { describe, expect, it } from 'vitest';

import type { ServerEvent, TaskMessage } from '@agent-chat/shared';

import { type Conversation, conversationReducer, noConversation } from '~/lib/conversation';

const message: TaskMessage = { id: 'm1', taskId: 'a', role: 'assistant', content: 'hi', timestamp: '2026-01-01T00:00:00Z' };
const open: Conversation = { ...noConversation, taskId: 'a' };

function receive(state: Conversation, event: ServerEvent): Conversation {
  return conversationReducer(state, { type: 'receive', event });
}

describe('conversation', () => {
  it('shows nothing of the previous task while the next one loads', () => {
    const state = conversationReducer({ ...open, messages: [message], isRunning: true, error: 'x' }, { type: 'open', taskId: 'b' });

    expect(state).toEqual({ taskId: 'b', messages: [], isLoading: true, isRunning: false, writingId: null, error: null });
  });

  it('ignores a message of another task', () => {
    expect(receive({ ...open, taskId: 'b' }, { type: 'message', taskId: 'a', message })).toEqual({ ...open, taskId: 'b' });
  });

  it('replaces its messages with the history, so a reconnect repeats nothing', () => {
    const state = receive({ ...open, messages: [message] }, { type: 'history', taskId: 'a', messages: [message], isRunning: true });

    expect(state).toMatchObject({ messages: [message], isLoading: false, isRunning: true });
  });

  it('keeps running between messages until the result', () => {
    const during = receive({ ...open, isRunning: true }, { type: 'message', taskId: 'a', message });
    const after = receive(during, { type: 'result', taskId: 'a', error: null });

    expect([during.isRunning, after.isRunning]).toEqual([true, false]);
  });

  it('grows a message while the agent writes it, and takes the whole text at the end', () => {
    const started = receive({ ...open, isRunning: true }, { type: 'message', taskId: 'a', message });
    const growing = receive(started, { type: 'text_delta', taskId: 'a', messageId: 'm1', delta: ' there' });
    const whole = receive(growing, { type: 'message_updated', taskId: 'a', message: { ...message, content: 'hi there!' } });

    expect(started.writingId).toBe('m1');
    expect(growing).toMatchObject({ messages: [{ content: 'hi there' }], writingId: 'm1' });
    expect(whole).toMatchObject({ messages: [{ content: 'hi there!' }], writingId: null, isRunning: true });
  });

  it('goes on writing when a background command ends meanwhile', () => {
    const tool: TaskMessage = { ...message, id: 't1', role: 'tool_use', toolName: 'Bash', toolInput: {}, status: 'done', output: null };

    const state = receive({ ...open, messages: [tool, message], writingId: 'm1' }, { type: 'message_updated', taskId: 'a', message: tool });

    expect(state.writingId).toBe('m1');
  });

  it('updates a tool call in place without taking the agent for busy', () => {
    const running: TaskMessage = {
      ...{ id: 't1', taskId: 'a', timestamp: '2026-01-01T00:00:00Z' },
      ...{ role: 'tool_use', toolName: 'Bash', toolInput: {}, status: 'running', output: null }
    };
    const ended: TaskMessage = { ...running, status: 'done', output: 'ok' };

    const state = receive({ ...open, messages: [running, message] }, { type: 'message_updated', taskId: 'a', message: ended });

    expect(state).toEqual({ ...open, messages: [ended, message] });
  });

  it.each<[string, ServerEvent]>([
    ['a failed turn', { type: 'result', taskId: 'a', error: 'No credit' }],
    ['a refused request', { type: 'error', taskId: 'a', message: 'No credit' }],
    ['an error about no task in particular', { type: 'error', taskId: null, message: 'No credit' }]
  ])('stops and shows the reason after %s', (_case, event) => {
    expect(receive({ ...open, isRunning: true }, event)).toMatchObject({ isRunning: false, error: 'No credit' });
  });
});
