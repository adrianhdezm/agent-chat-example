import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it } from 'vitest';

import { AgentEventReader } from '../../../src/agent/agent-event-reader.ts';
import type { AgentEvent } from '../../../src/models/agent.model.ts';

/** Feeds messages with only the fields the reader uses; the SDK's carry many more. */
function readAll(reader: AgentEventReader, ...messages: Record<string, unknown>[]): AgentEvent[] {
  return messages.flatMap((message) => reader.read({ session_id: 'sdk-1', ...message } as unknown as SDKMessage));
}

const bashCall = {
  type: 'assistant',
  message: { content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'ls' } }] }
};
const result = { type: 'result', subtype: 'success', is_error: false, result: 'Done', terminal_reason: 'completed' };
const turnEnd = { type: 'turn_end', sessionId: 'sdk-1', error: null };

function toolResult(content: unknown, isError = false): Record<string, unknown> {
  return { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content, is_error: isError }] } };
}

describe('agent-event-reader', () => {
  it('keeps text and tool calls in order and drops thinking and blank text', () => {
    // Arrange
    const content = [
      { type: 'thinking', thinking: 'hm' },
      { type: 'text', text: 'Looking.' },
      { type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'ls' } },
      { type: 'text', text: '\n' }
    ];

    // Act
    const events = readAll(new AgentEventReader(), { type: 'assistant', message: { content } });

    // Assert
    expect(events).toEqual([
      { type: 'text', text: 'Looking.' },
      { type: 'tool_start', toolUseId: 't1', toolName: 'Bash', toolInput: { command: 'ls' } }
    ]);
  });

  it('passes on text as it is written, and nothing of thinking or tool input', () => {
    // Arrange
    const events = [
      { type: 'message_start' },
      { type: 'content_block_start', content_block: { type: 'thinking' } },
      { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'hm' } },
      { type: 'content_block_start', content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Hel' } },
      { type: 'content_block_delta', delta: { type: 'text_delta', text: 'lo' } },
      { type: 'content_block_stop' },
      { type: 'content_block_start', content_block: { type: 'tool_use', id: 't1' } },
      { type: 'content_block_delta', delta: { type: 'input_json_delta', partial_json: '{' } }
    ];

    // Act
    const read = readAll(new AgentEventReader(), ...events.map((event) => ({ type: 'stream_event', event })));

    // Assert
    expect(read).toEqual([{ type: 'text_start' }, { type: 'text_delta', delta: 'Hel' }, { type: 'text_delta', delta: 'lo' }]);
  });

  it('leaves a failed request to the result that repeats it', () => {
    const message = {
      type: 'assistant',
      error: 'authentication_failed',
      message: { content: [{ type: 'text', text: 'Invalid API key' }] }
    };

    expect(readAll(new AgentEventReader(), message)).toEqual([]);
  });

  it.each([
    ['text', toolResult('a.txt\n'), 'done', 'a.txt'],
    [
      'blocks',
      toolResult([
        { type: 'text', text: 'a' },
        { type: 'image', source: {} }
      ]),
      'done',
      'a\n[image]'
    ],
    ['nothing', toolResult(''), 'done', null],
    ['an error', toolResult('<tool_use_error>No such file</tool_use_error>', true), 'failed', 'No such file'],
    ['a long text', toolResult('x'.repeat(10_001)), 'done', `${'x'.repeat(10_000)}\n... (shortened)`]
  ])('ends a tool call that answers with %s', (_case, message, status, output) => {
    expect(readAll(new AgentEventReader(), message)).toEqual([{ type: 'tool_end', toolUseId: 't1', status, output }]);
  });

  it.each([
    ['started there', [{ type: 'system', subtype: 'task_started', task_id: 'b1', tool_use_id: 't1', is_backgrounded: true }]],
    [
      'moved there later',
      [
        { type: 'system', subtype: 'task_started', task_id: 'b1', tool_use_id: 't1', is_backgrounded: false },
        { type: 'system', subtype: 'task_updated', task_id: 'b1', patch: { is_backgrounded: true } }
      ]
    ]
  ])('keeps a background command %s running past its turn, until its notification', (_case, taskMessages) => {
    // Arrange
    const reader = new AgentEventReader();

    // Act
    const duringTurn = readAll(reader, bashCall, ...taskMessages, toolResult('Command running in background'), result);
    const taskIds = reader.backgroundTaskIds();
    const afterwards = readAll(reader, { type: 'system', subtype: 'task_notification', task_id: 'b1', status: 'completed' });

    // Assert
    expect(duringTurn.slice(1)).toEqual([turnEnd]);
    expect(taskIds).toEqual(['b1']);
    expect(afterwards).toEqual([{ type: 'tool_end', toolUseId: 't1', status: 'done', output: null }]);
    expect(reader.backgroundTaskIds()).toEqual([]);
  });

  it('ends a foreground command once, with its output', () => {
    const events = readAll(
      new AgentEventReader(),
      { type: 'system', subtype: 'task_started', task_id: 'b1', tool_use_id: 't1', is_backgrounded: false },
      { type: 'system', subtype: 'task_notification', task_id: 'b1', status: 'completed' },
      toolResult('built')
    );

    expect(events).toEqual([{ type: 'tool_end', toolUseId: 't1', status: 'done', output: 'built' }]);
  });

  it('marks a call left without a result as stopped when its turn ends', () => {
    const events = readAll(new AgentEventReader(), bashCall, result);

    expect(events.slice(1)).toEqual([{ type: 'tool_end', toolUseId: 't1', status: 'stopped', output: null }, turnEnd]);
  });

  it.each([
    ['a finished turn', { subtype: 'success', is_error: false, result: 'Done' }, null],
    ['a turn stopped on request', { subtype: 'error_during_execution', errors: ['[diagnostic]'], terminal_reason: 'aborted_tools' }, null],
    ['a success flagged as an error', { subtype: 'success', is_error: true, result: 'Invalid API key' }, 'Invalid API key'],
    ['too many steps', { subtype: 'error_max_turns', errors: [] }, 'The agent stopped after reaching its limit of steps'],
    ['a failure with reasons', { subtype: 'error_during_execution', errors: ['a', 'b'] }, 'a\nb'],
    ['a failure without one', { subtype: 'error_during_execution', errors: [] }, 'The agent failed']
  ])('ends the turn after %s', (_case, fields, error) => {
    expect(readAll(new AgentEventReader(), { type: 'result', ...fields })).toEqual([{ ...turnEnd, error }]);
  });
});
