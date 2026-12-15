import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it } from 'vitest';

import { readAgentEvents } from '../../../src/agent/agent-event-reader.ts';
import type { AgentEvent } from '../../../src/models/agent.model.ts';

/** Reads a message with only the fields the reader uses; the SDK's carry many more. */
function read(message: Record<string, unknown>): AgentEvent[] {
  return readAgentEvents(message as unknown as SDKMessage);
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
    const events = read({ type: 'assistant', message: { content } });

    // Assert
    expect(events).toEqual([
      { type: 'text', text: 'Looking.' },
      { type: 'tool_use', toolName: 'Bash', toolInput: { command: 'ls' } }
    ]);
  });

  it.each([
    ['success', true],
    ['error_max_turns', false],
    ['error_during_execution', false]
  ])('ends the turn after %s with success %s', (subtype, success) => {
    expect(read({ type: 'result', subtype })).toEqual([{ type: 'result', success }]);
  });

  it.each(['user', 'system'])('shows nothing of a %s message', (type) => {
    expect(read({ type, message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'a.txt' }] } })).toEqual([]);
  });
});
