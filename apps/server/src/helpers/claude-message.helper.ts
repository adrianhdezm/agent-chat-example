import type { SDKMessage, SDKPartialAssistantMessage, SDKResultMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';

import { type TurnOutcome, toolInputSchema } from '@agent-chat/protocol';

import type { AgentEvent } from '../models/agent.model.ts';

function readOutcome({ subtype, is_error: isError, terminal_reason: reason }: SDKResultMessage): TurnOutcome {
  if (subtype === 'success') {
    // A request the API refused, such as for bad credentials, ends a turn as a success that is an error.
    return isError ? 'failed' : 'completed';
  }
  // The SDK counts an interrupted turn as an error, and only tells it apart here.
  return reason === 'aborted_streaming' || reason === 'aborted_tools' ? 'stopped' : 'failed';
}

function readTextDelta({ event, parent_tool_use_id: parent }: SDKPartialAssistantMessage): AgentEvent[] {
  // A subagent's reply is not the thread's.
  if (parent !== null || event.type !== 'content_block_delta' || event.delta.type !== 'text_delta') {
    return [];
  }
  return [{ type: 'text_delta', text: event.delta.text }];
}

function readToolResults({ message }: Pick<SDKUserMessage, 'message'>): AgentEvent[] {
  if (typeof message.content === 'string') {
    return [];
  }
  return message.content.flatMap((block): AgentEvent[] =>
    block.type === 'tool_result' ? [{ type: 'tool_finished', toolUseId: block.tool_use_id, isError: block.is_error ?? false }] : []
  );
}

/**
 * Reads the messages of one agent, in order, each reduced to what a thread shows of it, which for most kinds is nothing. It keeps
 * the cost so far, as the SDK gives a running total and a thread shows each turn's own.
 */
export function createAgentEventReader(): (message: SDKMessage) => AgentEvent[] {
  let costSoFar = 0;

  const readTurnEnd = (result: SDKResultMessage): AgentEvent => {
    // A total below the last one started again from zero.
    const costUsd = result.total_cost_usd >= costSoFar ? result.total_cost_usd - costSoFar : result.total_cost_usd;
    costSoFar = result.total_cost_usd;
    return {
      type: 'turn_ended',
      outcome: readOutcome(result),
      durationMs: result.duration_ms,
      costUsd
    };
  };

  return (message) => {
    switch (message.type) {
      case 'result':
        return [readTurnEnd(message)];
      case 'system':
        // The SDK sends its `init` again at the start of every turn.
        return message.subtype === 'init' ? [{ type: 'turn_started' }] : [];
      case 'stream_event':
        return readTextDelta(message);
      case 'user':
        return readToolResults(message);
      case 'assistant':
        return message.message.content.flatMap((block): AgentEvent[] => {
          if (block.type === 'text' && block.text.trim() !== '') {
            return [{ type: 'text', text: block.text }];
          }
          if (block.type === 'tool_use') {
            const toolInput = toolInputSchema.safeParse(block.input).data ?? {};
            return [{ type: 'tool_started', toolUseId: block.id, toolName: block.name, toolInput }];
          }
          return [];
        });
      default:
        return [];
    }
  };
}
