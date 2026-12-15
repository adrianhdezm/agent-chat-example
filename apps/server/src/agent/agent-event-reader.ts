import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';

import { toolInputSchema } from '@agent-chat/shared';

import type { AgentEvent } from '../models/agent.model.ts';

/** Reduces one SDK message to what a thread shows of it, which for most kinds is nothing. */
export function readAgentEvents(message: SDKMessage): AgentEvent[] {
  if (message.type === 'result') {
    return [{ type: 'result', success: message.subtype === 'success' }];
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
