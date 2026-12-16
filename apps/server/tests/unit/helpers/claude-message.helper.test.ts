import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it } from 'vitest';

import { toAgentEvents } from '../../../src/helpers/claude-message.helper.ts';
import type { AgentEvent } from '../../../src/models/agent.model.ts';

/** Maps a message with only the fields the helper uses; the SDK's carry many more. */
function map(message: Record<string, unknown>): AgentEvent[] {
  return toAgentEvents(message as unknown as SDKMessage);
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
    const events = map({ type: 'assistant', message: { content } });

    // Assert
    expect(events).toEqual([
      { type: 'text', text: 'Looking.' },
      { type: 'tool_use', toolName: 'Bash', toolInput: { command: 'ls' } }
    ]);
  });

  it.each([
    ['success', 'completed', 'completed'],
    ['error_max_turns', 'max_turns', 'failed'],
    ['error_during_execution', undefined, 'failed'],
    ['error_during_execution', 'aborted_streaming', 'stopped'],
    ['error_during_execution', 'aborted_tools', 'stopped']
  ])('reads a turn that ended with %s, because of %s, as %s', (subtype, reason, outcome) => {
    expect(map({ type: 'result', subtype, terminal_reason: reason })).toEqual([{ type: 'turn_ended', outcome }]);
  });

  it.each(['user', 'system'])('shows nothing of a %s message', (type) => {
    expect(map({ type, message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'a.txt' }] } })).toEqual([]);
  });
});
