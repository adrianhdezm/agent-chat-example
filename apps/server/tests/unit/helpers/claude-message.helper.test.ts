import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it } from 'vitest';

import { createAgentEventReader } from '../../../src/helpers/claude-message.helper.ts';
import type { AgentEvent } from '../../../src/models/agent.model.ts';

/** Reads messages with only the fields the helper uses, in order, with one reader; the SDK's carry many more. */
function read(...messages: Record<string, unknown>[]): AgentEvent[] {
  const reader = createAgentEventReader();
  return messages.flatMap((message) => reader(message as unknown as SDKMessage));
}

function result(fields: Record<string, unknown>): Record<string, unknown> {
  return { type: 'result', subtype: 'success', is_error: false, duration_ms: 1200, total_cost_usd: 0, ...fields };
}

describe('claude-message.helper', () => {
  it('keeps text and tool calls in order and drops thinking and blank text', () => {
    // Arrange
    const content = [
      { type: 'thinking', thinking: 'hm' },
      { type: 'text', text: 'Looking.' },
      { type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'ls' } },
      { type: 'text', text: '\n' }
    ];

    // Act
    const events = read({ type: 'assistant', message: { content } });

    // Assert
    expect(events).toEqual([
      { type: 'text', text: 'Looking.' },
      { type: 'tool_started', toolUseId: 't1', toolName: 'Bash', toolInput: { command: 'ls' } }
    ]);
  });

  it('reads the pieces of the reply being written, and not those of a subagent or of a tool call', () => {
    const delta = (delta: Record<string, unknown>, parent: string | null = null) => ({
      type: 'stream_event',
      parent_tool_use_id: parent,
      event: { type: 'content_block_delta', index: 0, delta }
    });

    const events = read(
      delta({ type: 'text_delta', text: 'Look' }),
      delta({ type: 'input_json_delta', partial_json: '{"com' }),
      delta({ type: 'text_delta', text: 'ing' }, 't1'),
      { type: 'stream_event', parent_tool_use_id: null, event: { type: 'message_stop' } }
    );

    expect(events).toEqual([{ type: 'text_delta', text: 'Look' }]);
  });

  it('reads which tool calls finished, and which failed', () => {
    const content = [
      { type: 'tool_result', tool_use_id: 't1', content: 'a.txt' },
      { type: 'tool_result', tool_use_id: 't2', content: 'No such file', is_error: true }
    ];

    const events = read({ type: 'user', message: { role: 'user', content } }, { type: 'user', message: { role: 'user', content: 'hi' } });

    expect(events).toEqual([
      { type: 'tool_finished', toolUseId: 't1', isError: false },
      { type: 'tool_finished', toolUseId: 't2', isError: true }
    ]);
  });

  it.each([
    ['success', 'completed', 'completed'],
    ['error_max_turns', 'max_turns', 'failed'],
    ['error_during_execution', undefined, 'failed'],
    ['error_during_execution', 'aborted_streaming', 'stopped'],
    ['error_during_execution', 'aborted_tools', 'stopped']
  ])('reads a turn that ended with %s, because of %s, as %s', (subtype, reason, outcome) => {
    expect(read(result({ subtype, terminal_reason: reason }))).toMatchObject([{ type: 'turn_ended', outcome }]);
  });

  it('gives each turn its own cost from the running total, and starts again when the total does', () => {
    const events = read(result({ total_cost_usd: 0.25 }), result({ total_cost_usd: 0.75 }), result({ total_cost_usd: 0.125 }));

    expect(events.map((event) => (event.type === 'turn_ended' ? event.costUsd : undefined))).toEqual([0.25, 0.5, 0.125]);
  });

  it('reads a turn that ended on an error of the API as failed, though the SDK calls it a success', () => {
    const events = read(result({ subtype: 'success', is_error: true, terminal_reason: 'api_error' }));

    expect(events).toEqual([{ type: 'turn_ended', outcome: 'failed', durationMs: 1200, costUsd: 0 }]);
  });

  it('reads the start of each turn, and nothing else of the system messages', () => {
    const events = read({ type: 'system', subtype: 'init' }, { type: 'system', subtype: 'status' });

    expect(events).toEqual([{ type: 'turn_started' }]);
  });
});
