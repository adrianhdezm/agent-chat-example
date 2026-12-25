import { describe, expect, it } from 'vitest';

import type { ServerEvent, ThreadMessage } from '@cortex/protocol';

import {
  type OpenThreadState,
  type SpokenMessage,
  type ToolUse,
  noOpenThread,
  openThreadReducer
} from '~/state/open-thread/open-thread.reducer';
import { groupToolUses } from '~/state/open-thread/open-thread.selectors';

const message: SpokenMessage = { role: 'assistant', content: 'hi' };
const open: OpenThreadState = { ...noOpenThread, threadId: 'a' };

/** What a turn used. */
const tokens = { inputTokens: 1200, cachedInputTokens: 900, cacheWriteInputTokens: 200, outputTokens: 30 } as const;

function receive(state: OpenThreadState, ...events: ServerEvent[]): OpenThreadState {
  return events.reduce((current, event) => openThreadReducer(current, { type: 'received', event }), state);
}

/** The id of the `send` of a message, which the server gives back with what answers it. */
const sendOf = (content: string) => `send-${content}`;

/** A message is sent from the message box, with nothing picked for it. */
const sending = (content: string, commandId = sendOf(content)) =>
  ({ type: 'sent', content, files: [], commandId, model: null, effort: null, isAside: false }) as const;

function stored(role: ThreadMessage['role'], content: string, seq = 1): ThreadMessage {
  const commandId = role === 'user' ? sendOf(content) : null;
  return {
    id: `${role}-${content}`,
    threadId: 'a',
    role,
    content,
    files: [],
    seq,
    commandId,
    model: null,
    effort: null,
    createdAt: '2026-01-01T00:00:00Z'
  };
}

/** A message of the user's as the screen holds it once the server said it: with the server's id for it, and when it was said. */
function said(content: string): SpokenMessage {
  const { id, role, files, createdAt } = stored('user', content);
  return { id, role, content, files, createdAt };
}

function added(role: ThreadMessage['role'], content: string, threadId = 'a'): ServerEvent {
  return { type: 'message_added', threadId, message: { ...stored(role, content), threadId } };
}

function turnEnded(outcome: 'completed' | 'stopped' | 'failed'): ServerEvent {
  return {
    type: 'turn_ended',
    threadId: 'a',
    outcome,
    durationMs: 1200,
    ...tokens,
    seq: 1
  };
}

const toolUse = (toolName: string, status: ToolUse['status'] = 'running'): ToolUse => ({
  role: 'tool_use',
  toolUseId: toolName,
  toolName,
  toolInput: {},
  status
});

describe('open-thread', () => {
  it('shows nothing of the previous thread once another is opened', () => {
    const state = openThreadReducer({ ...open, entries: [message], status: 'working', error: 'x' }, { type: 'opened', threadId: 'b' });

    expect(state).toEqual({ ...noOpenThread, threadId: 'b', status: 'opening' });
  });

  it('keeps its messages when it is opened again', () => {
    const state: OpenThreadState = { ...open, entries: [message] };

    expect(openThreadReducer(state, { type: 'opened', threadId: 'a' })).toBe(state);
  });

  it('shows nothing once it is closed', () => {
    expect(openThreadReducer({ ...open, entries: [message], status: 'working' }, { type: 'closed' })).toBe(noOpenThread);
  });

  it('closes a deleted thread only if it is still the open one', () => {
    expect(openThreadReducer(open, { type: 'deleted', threadId: 'a' })).toEqual({ ...noOpenThread, goneThreadId: 'a' });
    expect(openThreadReducer(open, { type: 'deleted', threadId: 'b' })).toBe(open);
  });

  it('closes when the server says it was deleted, and remembers it is gone', () => {
    const state = receive({ ...open, entries: [message], status: 'working' }, { type: 'thread_deleted', threadId: 'a' });

    expect(state).toEqual({ ...noOpenThread, goneThreadId: 'a' });
  });

  it('forgets a thread that was gone once another is opened', () => {
    const state = openThreadReducer({ ...noOpenThread, goneThreadId: 'a' }, { type: 'opened', threadId: 'b' });

    expect(state.goneThreadId).toBeNull();
  });

  it('shows the agent at work, and what it has written so far, when it is opened in the middle of a turn', () => {
    const opening = openThreadReducer(noOpenThread, { type: 'opened', threadId: 'a' });

    const state = receive(opening, {
      type: 'subscribed',
      threadId: 'a',
      messages: [],
      turns: [],
      toolCalls: [],
      isWorking: true,
      partialReply: 'Hel',
      queuedMessages: [{ content: 'And?', files: [], commandId: sendOf('And?'), isNext: false }]
    });

    expect(state).toEqual({
      ...open,
      entries: [{ role: 'assistant', content: 'Hel', isPartial: true }],
      status: 'working',
      queuedMessages: [{ content: 'And?', files: [], commandId: sendOf('And?'), isNext: false }]
    });
  });

  it('is stopping until the turn ends, and keeps what still comes in', () => {
    // Arrange
    const stopping = openThreadReducer({ ...open, entries: [message], status: 'working' }, { type: 'stop_requested' });

    // Act
    const late = receive(stopping, added('assistant', 'As far as I'));
    const stopped = receive(late, turnEnded('stopped'));

    // Assert
    expect([stopping.status, late.status]).toEqual(['stopping', 'stopping']);
    expect(stopped).toEqual({
      ...open,
      entries: [
        message,
        { role: 'assistant', content: 'As far as I' },
        { role: 'turn_ended', outcome: 'stopped', durationMs: 1200, ...tokens }
      ],
      status: 'idle',
      error: null
    });
  });

  it.each<[OpenThreadState['status'], OpenThreadState['status']]>([
    ['sending', 'working'],
    ['idle', 'idle'],
    ['stopping', 'stopping']
  ])('is %s until the server has the message, then %s until a turn starts or ends', (before, after) => {
    expect(receive({ ...open, status: before }, added('user', 'hi')).status).toBe(after);
  });

  it.each<[OpenThreadState['status'], OpenThreadState['status']]>([
    ['idle', 'sending'],
    ['working', 'working'],
    ['stopping', 'stopping']
  ])('is, when a message is sent while it is %s, %s', (before, after) => {
    expect(openThreadReducer({ ...open, status: before }, sending('hi')).status).toBe(after);
  });

  it('keeps a message sent while the agent works apart, until its turn starts', () => {
    // Act
    const queued = receive(
      { ...open, status: 'sending' },
      { type: 'message_queued', threadId: 'a', content: 'And?', files: [], commandId: sendOf('And?') }
    );
    const started = receive(queued, turnEnded('completed'), added('user', 'And?'), { type: 'turn_started', threadId: 'a' });

    // Assert
    expect(queued).toMatchObject({ entries: [], queuedMessages: [{ content: 'And?' }], status: 'working' });
    expect(started.queuedMessages).toEqual([]);
    expect(started.entries.at(-1)).toEqual({ ...said('And?'), hasWaited: true });
  });

  it('works again when a message that waited starts its turn', () => {
    const ended = receive({ ...open, status: 'working' }, turnEnded('completed'));

    expect([ended.status, receive(ended, { type: 'turn_started', threadId: 'a' }).status]).toEqual(['idle', 'working']);
  });

  it('ignores an event of another thread', () => {
    expect(receive(open, added('assistant', 'hi', 'b'))).toEqual(open);
  });

  it('replaces its messages with the ones it is subscribed with, so a reconnect repeats nothing', () => {
    const state = receive(
      { ...open, entries: [message], status: 'working' },
      {
        type: 'subscribed',
        threadId: 'a',
        messages: [stored('assistant', 'hi')],
        turns: [],
        toolCalls: [],
        isWorking: false,
        partialReply: null,
        queuedMessages: []
      }
    );

    expect(state).toEqual({ ...open, entries: [stored('assistant', 'hi')] });
  });

  it('shows each turn that ended where the server kept it, before a reply still being written', () => {
    // Arrange
    const turn = { outcome: 'completed', durationMs: 1200, ...tokens } as const;
    const messages = [stored('user', 'one', 1), stored('assistant', 'Done.', 2), stored('user', 'two', 5)];
    const [question, reply, next] = messages;

    // Act
    const state = receive(open, {
      type: 'subscribed',
      threadId: 'a',
      messages,
      turns: [
        { ...turn, seq: 3 },
        { ...turn, outcome: 'stopped', seq: 4 }
      ],
      toolCalls: [],
      isWorking: true,
      partialReply: 'On',
      queuedMessages: []
    });

    // Assert
    expect(state.entries).toEqual([
      question,
      reply,
      { ...turn, role: 'turn_ended' },
      { ...turn, role: 'turn_ended', outcome: 'stopped' },
      next,
      { role: 'assistant', content: 'On', isPartial: true }
    ]);
  });

  it('puts each saved tool call back where the server kept it, among the messages and the ends of turns', () => {
    // Arrange
    const turn = { outcome: 'completed', durationMs: 1200, ...tokens } as const;
    const call = { toolInput: {}, nativeToolName: 'x', status: 'done' } as const;

    // Act
    const state = receive(open, {
      type: 'subscribed',
      threadId: 'a',
      messages: [stored('user', 'one', 1), stored('assistant', 'Done.', 3)],
      turns: [
        { ...turn, seq: 5 },
        { ...turn, seq: 7 }
      ],
      toolCalls: [
        { ...call, toolUseId: 't4', toolName: 'glob', seq: 8, status: 'running' },
        { ...call, toolUseId: 't1', toolName: 'bash', seq: 2 },
        { ...call, toolUseId: 't2', toolName: 'read', seq: 4 },
        { ...call, toolUseId: 't3', toolName: 'edit', seq: 6 }
      ],
      isWorking: true,
      partialReply: null,
      queuedMessages: []
    });

    // Assert
    expect(state.entries.map((entry) => (entry.role === 'tool_use' ? `${entry.toolName} ${entry.status}` : entry.role))).toEqual([
      'user',
      'bash done',
      'assistant',
      'read done',
      'turn_ended',
      'edit done',
      'turn_ended',
      'glob running'
    ]);
  });

  it('marks the last of the tool calls with an id, which Codex uses again in each turn', () => {
    const started = {
      type: 'tool_started',
      threadId: 'a',
      toolUseId: 'item_1',
      toolName: 'bash',
      nativeToolName: 'x',
      toolInput: {},
      seq: 1
    } as const;

    const state = receive(open, started, { type: 'tool_finished', threadId: 'a', toolUseId: 'item_1', isError: true }, started, {
      type: 'tool_finished',
      threadId: 'a',
      toolUseId: 'item_1',
      isError: false
    });

    expect(state.entries).toMatchObject([{ status: 'failed' }, { status: 'done' }]);
  });

  it('adds what happens in order, and marks each tool call when it finishes', () => {
    // Act
    const state = receive(
      open,
      added('user', 'list files'),
      {
        type: 'tool_started',
        threadId: 'a',
        toolUseId: 't1',
        toolName: 'bash',
        nativeToolName: 'Bash',
        toolInput: { command: 'ls' },
        seq: 1
      },
      { type: 'tool_started', threadId: 'a', toolUseId: 't2', toolName: 'read', nativeToolName: 'Read', toolInput: {}, seq: 1 },
      { type: 'tool_finished', threadId: 'a', toolUseId: 't2', isError: true },
      { type: 'tool_finished', threadId: 'a', toolUseId: 't1', isError: false },
      added('assistant', 'None.')
    );

    // Assert
    expect(state.entries).toEqual([
      said('list files'),
      { role: 'tool_use', toolUseId: 't1', toolName: 'bash', toolInput: { command: 'ls' }, status: 'done' },
      { role: 'tool_use', toolUseId: 't2', toolName: 'read', toolInput: {}, status: 'failed' },
      { role: 'assistant', content: 'None.' }
    ]);
  });

  it('writes a reply out as its pieces come, in the place the whole of it then takes', () => {
    // Act
    const writing = receive(open, added('user', 'hi'), { type: 'message_delta', threadId: 'a', text: 'Hel' });
    const written = receive(writing, { type: 'message_delta', threadId: 'a', text: 'lo' });
    const whole = receive(written, added('assistant', 'Hello'));

    // Assert
    expect(written.entries).toEqual([said('hi'), { role: 'assistant', content: 'Hello', isPartial: true }]);
    expect(whole.entries).toEqual([said('hi'), { role: 'assistant', content: 'Hello' }]);
  });

  it('keeps what the agent wrote of a reply it was stopped in', () => {
    const state = receive(open, { type: 'message_delta', threadId: 'a', text: 'As far as I' }, turnEnded('stopped'));

    expect(state.entries).toEqual([
      { role: 'assistant', content: 'As far as I' },
      { role: 'turn_ended', outcome: 'stopped', durationMs: 1200, ...tokens }
    ]);
  });

  it('keeps what the agent wrote before it died, apart from what the next one writes', () => {
    const state = receive(
      open,
      { type: 'message_delta', threadId: 'a', text: 'As far as I' },
      { type: 'agent_failed', threadId: 'a', message: 'No agent' },
      added('user', 'Again?'),
      added('assistant', 'Yes.')
    );

    expect(state.entries).toEqual([{ role: 'assistant', content: 'As far as I' }, said('Again?'), { role: 'assistant', content: 'Yes.' }]);
  });

  it('says the agent goes on without what was said, and keeps showing it at work', () => {
    const state = receive({ ...open, status: 'working' }, { type: 'agent_reset', threadId: 'a', message: 'Starts again' });

    expect(state).toMatchObject({ status: 'working', error: 'Starts again' });
  });

  it('says that an MCP server failed, and still what else holds the agent up', () => {
    const working = receive({ ...open, status: 'working' }, { type: 'agent_trouble', threadId: 'a', message: 'Reconnecting' });

    const state = receive(working, { type: 'mcp_server_failed', threadId: 'a', message: 'github could not be reached.' });

    expect(state).toMatchObject({ status: 'working', trouble: 'Reconnecting', error: 'github could not be reached.' });
  });

  it('keeps saying that the agent started again when the turn ends, until the next message', () => {
    const told = receive({ ...open, status: 'working' }, { type: 'agent_reset', threadId: 'a', message: 'Starts again' });

    const ended = receive(told, turnEnded('completed'));

    expect(ended).toMatchObject({ status: 'idle', error: 'Starts again' });
  });

  it.each<[string, ServerEvent]>([
    ['it does something again', { type: 'message_delta', threadId: 'a', text: 'Hel' }],
    ['its turn ends', turnEnded('failed')]
  ])('says what trouble the agent has, still at work, until %s', (_case, event) => {
    const troubled = receive({ ...open, status: 'working' }, { type: 'agent_trouble', threadId: 'a', message: 'Reconnecting... 1/5' });
    const queued = receive(troubled, { type: 'message_queued', threadId: 'a', content: 'And?', files: [], commandId: sendOf('And?') });

    expect(troubled).toMatchObject({ status: 'working', trouble: 'Reconnecting... 1/5', error: null });
    expect(queued.trouble).toBe('Reconnecting... 1/5');
    expect(receive(queued, event).trouble).toBeNull();
  });

  it('finds no thread the server does not have when it is opened, and keeps what was written in one being read', () => {
    const rejected: ServerEvent = { type: 'command_rejected', threadId: 'a', commandId: 'subscribe-a', reason: 'Thread not found' };

    const notFound = { ...noOpenThread, threadId: 'a', status: 'not_found' } as const;
    expect(receive({ ...open, status: 'opening' }, rejected)).toEqual(notFound);
    // Asked again after a reconnect.
    expect(receive(notFound, rejected)).toEqual(notFound);
    expect(
      receive(
        {
          ...open,
          entries: [{ ...message, isPartial: true }],
          status: 'working',
          queuedMessages: [{ content: 'And?', files: [], commandId: sendOf('And?'), isNext: false }]
        },
        rejected
      )
    ).toEqual({
      ...open,
      entries: [message, { role: 'user', content: 'And?', files: [], hasWaited: true }],
      error: 'Thread not found'
    });
  });

  it('gives back the messages the server refuses, by the id of their send, and not those it has', () => {
    // Arrange
    const rejected = (commandId: string): ServerEvent => ({ type: 'command_rejected', threadId: 'a', commandId, reason: 'No' });
    const sent = ['one', 'two', 'three', 'four', 'four'].reduce(
      (state, content, index) => openThreadReducer(state, sending(content, `${sendOf(content)}-${String(index)}`)),
      open
    );

    // Act
    const answered = receive(
      sent,
      { type: 'message_added', threadId: 'a', message: { ...stored('user', 'one'), commandId: 'send-one-0' } },
      { type: 'message_queued', threadId: 'a', content: 'two', files: [], commandId: 'send-two-1' }
    );
    const refused = receive(answered, rejected('send-four-4'), rejected('send-three-2'));

    // Assert
    expect(answered.sentMessages.map(({ content }) => content)).toEqual(['three', 'four', 'four']);
    expect(refused.sentMessages).toEqual([{ content: 'four', files: [], commandId: 'send-four-3' }]);
    expect(refused.refusedMessages.map(({ content }) => content)).toEqual(['four', 'three']);
    expect(receive(refused, rejected('send-nothing')).refusedMessages).toBe(refused.refusedMessages);
  });

  it('goes on with the turn and with what waits as one more message is refused', () => {
    const queuedMessages = [{ content: 'And?', files: [], commandId: sendOf('And?'), isNext: false }];
    const working: OpenThreadState = { ...open, entries: [message], status: 'working', queuedMessages };
    const rejected: ServerEvent = { type: 'command_rejected', threadId: 'a', commandId: sendOf('hi'), reason: 'No' };

    const refused = receive(openThreadReducer(working, sending('hi')), rejected);
    expect(refused).toMatchObject({ status: 'working', entries: [message], queuedMessages, error: 'No' });
    expect(refused.refusedMessages).toHaveLength(1);
    expect(receive(openThreadReducer(open, sending('hi')), rejected)).toMatchObject({ status: 'idle', error: 'No' });
  });

  it('does not give back a message that had arrived when the connection was lost', () => {
    const sent = openThreadReducer(open, sending('hi'));

    const state = receive(
      sent,
      {
        type: 'subscribed',
        threadId: 'a',
        messages: [stored('user', 'hi')],
        turns: [],
        toolCalls: [],
        isWorking: true,
        partialReply: null,
        queuedMessages: []
      },
      { type: 'command_rejected', threadId: 'a', commandId: sendOf('hi'), reason: 'Gone' }
    );

    expect(state.refusedMessages).toEqual([]);
  });

  it.each<[string, ServerEvent, string | null]>([
    ['a finished turn', turnEnded('completed'), null],
    ['a failed turn', turnEnded('failed'), 'The agent stopped before it was done'],
    ['a failed agent', { type: 'agent_failed', threadId: 'a', message: 'No agent' }, 'No agent'],
    [
      'a rejected command',
      { type: 'command_rejected', threadId: 'a', commandId: 'subscribe-a', reason: 'Thread not found' },
      'Thread not found'
    ],
    [
      'a command rejected unread',
      { type: 'command_rejected', threadId: null, commandId: null, reason: 'Invalid message' },
      'Invalid message'
    ]
  ])('stops working after %s, with the reason if there is one', (_case, event, error) => {
    expect(receive({ ...open, status: 'working' }, event)).toMatchObject({ status: 'idle', error });
  });

  it('groups the tool calls between two messages, in order', () => {
    const blocks = groupToolUses([toolUse('glob'), toolUse('read'), message, toolUse('edit')]);

    expect(blocks).toEqual([
      { role: 'tool_uses', toolUses: [toolUse('glob'), toolUse('read')] },
      message,
      { role: 'tool_uses', toolUses: [toolUse('edit')] }
    ]);
  });
});
