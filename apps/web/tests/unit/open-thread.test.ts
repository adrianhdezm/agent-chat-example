import { describe, expect, it } from 'vitest';

import type { ServerEvent } from '@agent-chat/protocol';

import { type OpenThreadState, type SpokenMessage, type ToolUse, groupToolUses, noOpenThread, openThreadReducer } from '~/lib/open-thread';

const message: SpokenMessage = { role: 'assistant', content: 'hi' };
const open: OpenThreadState = { ...noOpenThread, threadId: 'a' };

function receive(state: OpenThreadState, ...events: ServerEvent[]): OpenThreadState {
  return events.reduce((current, event) => openThreadReducer(current, { type: 'received', event }), state);
}

describe('open-thread', () => {
  it('shows nothing of the previous thread once another is opened', () => {
    const state = openThreadReducer({ ...open, entries: [message], status: 'working', error: 'x' }, { type: 'opened', threadId: 'b' });

    expect(state).toEqual({ threadId: 'b', entries: [], status: 'opening', error: null });
  });

  it('keeps its messages when it is opened again', () => {
    const state: OpenThreadState = { ...open, entries: [message] };

    expect(openThreadReducer(state, { type: 'opened', threadId: 'a' })).toBe(state);
  });

  it.each([
    ['closes when it is deleted', 'a', noOpenThread],
    ['stays open when another is deleted', 'b', open]
  ])('%s', (_case, threadId, state) => {
    expect(openThreadReducer(open, { type: 'closed', threadId })).toBe(state);
  });

  it('shows the agent at work when it is opened in the middle of a turn', () => {
    const opening = openThreadReducer(noOpenThread, { type: 'opened', threadId: 'a' });

    expect(receive(opening, { type: 'history', threadId: 'a', messages: [], isWorking: true }).status).toBe('working');
  });

  it('is stopping until the turn ends, and keeps what still comes in', () => {
    // Arrange
    const stopping = openThreadReducer({ ...open, entries: [message], status: 'working' }, { type: 'stop_requested' });

    // Act
    const late = receive(stopping, { type: 'assistant_message', threadId: 'a', content: 'As far as I' });
    const stopped = receive(late, { type: 'turn_ended', threadId: 'a', outcome: 'stopped' });

    // Assert
    expect([stopping.status, late.status]).toEqual(['stopping', 'stopping']);
    expect(stopped).toEqual({
      ...open,
      entries: [message, { role: 'assistant', content: 'As far as I' }, { role: 'stopped' }],
      status: 'idle',
      error: null
    });
  });

  it('is sending until the server has the message', () => {
    const sending = openThreadReducer(open, { type: 'sent' });

    expect(sending.status).toBe('sending');
    expect(receive(sending, { type: 'user_message', threadId: 'a', content: 'hi' }).status).toBe('working');
  });

  it('ignores an event of another thread', () => {
    expect(receive(open, { type: 'assistant_message', threadId: 'b', content: 'hi' })).toEqual(open);
  });

  it('replaces its messages with the history, so a reconnect repeats nothing', () => {
    const stored = { ...message, id: 'm1', threadId: 'a', createdAt: '2026-01-01T00:00:00Z' };

    const state = receive(
      { ...open, entries: [message], status: 'working' },
      { type: 'history', threadId: 'a', messages: [stored], isWorking: false }
    );

    expect(state).toEqual({ ...open, entries: [stored] });
  });

  it('adds what happens in order, working until the turn ends', () => {
    // Act
    const asked = receive(open, { type: 'user_message', threadId: 'a', content: 'list files' });
    const working = receive(asked, { type: 'tool_use', threadId: 'a', toolName: 'Bash', toolInput: { command: 'ls' } });
    const answered = receive(working, { type: 'assistant_message', threadId: 'a', content: 'None.' });

    // Assert
    expect([asked.status, working.status, answered.status]).toEqual(['working', 'working', 'working']);
    expect(answered.entries).toEqual([
      { role: 'user', content: 'list files' },
      { role: 'tool_use', toolName: 'Bash', toolInput: { command: 'ls' } },
      { role: 'assistant', content: 'None.' }
    ]);
  });

  it.each<[string, ServerEvent, string | null]>([
    ['a finished turn', { type: 'turn_ended', threadId: 'a', outcome: 'completed' }, null],
    ['a failed turn', { type: 'turn_ended', threadId: 'a', outcome: 'failed' }, 'The agent stopped before it was done'],
    ['an error', { type: 'error', threadId: 'a', message: 'No agent' }, 'No agent'],
    ['an error about no thread in particular', { type: 'error', threadId: null, message: 'Invalid message' }, 'Invalid message']
  ])('stops working after %s, with the reason if there is one', (_case, event, error) => {
    expect(receive({ ...open, status: 'working' }, event)).toEqual({ ...open, error });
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
