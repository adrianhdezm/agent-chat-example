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

interface TokenCount {
  readonly inputTokens: number;
  readonly cachedInputTokens: number;
  readonly outputTokens: number;
}

const NO_TOKENS: TokenCount = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };

/** The tokens of every model the agent used so far. The result's own `usage` leaves out a reply that was stopped. */
function readTokensSoFar({ modelUsage }: SDKResultMessage): TokenCount {
  return Object.values(modelUsage).reduce<TokenCount>(
    (total, usage) => ({
      inputTokens: total.inputTokens + usage.inputTokens + usage.cacheReadInputTokens + usage.cacheCreationInputTokens,
      cachedInputTokens: total.cachedInputTokens + usage.cacheReadInputTokens,
      outputTokens: total.outputTokens + usage.outputTokens
    }),
    NO_TOKENS
  );
}

/**
 * Reads the messages of one agent, in order, each reduced to what a thread shows of it, which for most kinds is nothing. It keeps
 * the tokens so far, as the SDK gives a running total and a thread shows each turn's own.
 */
export function createAgentEventReader(): (message: SDKMessage) => AgentEvent[] {
  let before: TokenCount = NO_TOKENS;

  const readTurnEnd = (result: SDKResultMessage): AgentEvent => {
    const total = readTokensSoFar(result);
    // A total below the last one started again from zero.
    const hasRestarted =
      total.inputTokens < before.inputTokens ||
      total.cachedInputTokens < before.cachedInputTokens ||
      total.outputTokens < before.outputTokens;
    const start = hasRestarted ? NO_TOKENS : before;
    before = total;
    return {
      type: 'turn_ended',
      outcome: readOutcome(result),
      durationMs: result.duration_ms,
      inputTokens: total.inputTokens - start.inputTokens,
      cachedInputTokens: total.cachedInputTokens - start.cachedInputTokens,
      outputTokens: total.outputTokens - start.outputTokens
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
