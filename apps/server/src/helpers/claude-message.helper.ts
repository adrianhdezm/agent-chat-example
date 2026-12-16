import type { SDKMessage, SDKResultMessage } from '@anthropic-ai/claude-agent-sdk';

import { type TurnOutcome, toolInputSchema } from '@agent-chat/protocol';

import type { AgentEvent } from '../models/agent.model.ts';

function readOutcome({ subtype, terminal_reason: reason }: SDKResultMessage): TurnOutcome {
  if (subtype === 'success') {
    return 'completed';
  }
  // The SDK counts an interrupted turn as an error, and only tells it apart here.
  return reason === 'aborted_streaming' || reason === 'aborted_tools' ? 'stopped' : 'failed';
}

/** Reduces one SDK message to what a thread shows of it, which for most kinds is nothing. */
export function toAgentEvents(message: SDKMessage): AgentEvent[] {
  if (message.type === 'result') {
    return [{ type: 'turn_ended', outcome: readOutcome(message) }];
  }
  if (message.type !== 'assistant') {
    return [];
  }
  return message.message.content.flatMap((block): AgentEvent[] => {
    if (block.type === 'text' && block.text.trim() !== '') {
      return [{ type: 'text', text: block.text }];
    }
    if (block.type === 'tool_use') {
      return [{ type: 'tool_use', toolName: block.name, toolInput: toolInputSchema.safeParse(block.input).data ?? {} }];
    }
    return [];
  });
}
