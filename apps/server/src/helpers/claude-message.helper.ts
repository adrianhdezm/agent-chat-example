import type {
  SDKMessage,
  SDKPartialAssistantMessage,
  SDKResultMessage,
  SDKSystemMessage,
  SDKUserMessage
} from '@anthropic-ai/claude-agent-sdk';

import { type CommonToolName, type TokenUsage, type TurnOutcome, toolInputSchema } from '@agent-chat/protocol';

import type { AgentEvent } from '../models/agent.model.ts';

/** Claude's tools that have a common name; the rest keep their own, such as `WebFetch`. */
const COMMON_TOOL_NAMES: Partial<Record<string, CommonToolName>> = {
  Bash: 'bash',
  Read: 'read',
  Write: 'write',
  Edit: 'edit',
  Glob: 'glob',
  Grep: 'grep',
  WebSearch: 'webSearch'
};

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

const NO_TOKENS: TokenUsage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };

/** The tokens of every model the agent used so far. The result's own `usage` leaves out a reply that was stopped. */
function readTokensSoFar({ modelUsage }: SDKResultMessage): TokenUsage {
  return Object.values(modelUsage).reduce<TokenUsage>(
    (total, usage) => ({
      inputTokens: total.inputTokens + usage.inputTokens + usage.cacheReadInputTokens + usage.cacheCreationInputTokens,
      cachedInputTokens: total.cachedInputTokens + usage.cacheReadInputTokens,
      outputTokens: total.outputTokens + usage.outputTokens
    }),
    NO_TOKENS
  );
}

/**
 * Reads the messages of one session, in order, each reduced to what a thread shows of it, which for most kinds is nothing. It keeps
 * the tokens so far, as the SDK gives a running total and a thread shows each turn's own.
 */
export function createAgentEventReader(): (message: SDKMessage) => AgentEvent[] {
  let before: TokenUsage = NO_TOKENS;
  let sessionId: string | undefined;

  /** A turn starts; the first, and any that names another session, gives what continues the session. */
  const readInit = ({ session_id: id }: SDKSystemMessage): AgentEvent[] => {
    if (id === sessionId) {
      return [{ type: 'turn_started' }];
    }
    sessionId = id;
    return [{ type: 'session_resumable', state: { harness: 'claude', data: { sessionId: id } } }, { type: 'turn_started' }];
  };

  const readTurnEnd = (result: SDKResultMessage): AgentEvent => {
    const total = readTokensSoFar(result);
    // A total below the last one started again from zero.
    const hasRestarted =
      total.inputTokens < before.inputTokens ||
      total.cachedInputTokens < before.cachedInputTokens ||
      total.outputTokens < before.outputTokens;
    const start = hasRestarted ? NO_TOKENS : before;
    before = total;
    const turn = {
      outcome: readOutcome(result),
      durationMs: result.duration_ms,
      inputTokens: total.inputTokens - start.inputTokens,
      cachedInputTokens: total.cachedInputTokens - start.cachedInputTokens,
      outputTokens: total.outputTokens - start.outputTokens
    };
    return { type: 'turn_ended', turn };
  };

  return (message) => {
    switch (message.type) {
      case 'result':
        return [readTurnEnd(message)];
      case 'system':
        // The SDK sends its `init` again at the start of every turn.
        return message.subtype === 'init' ? readInit(message) : [];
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
            const toolName = COMMON_TOOL_NAMES[block.name] ?? block.name;
            return [{ type: 'tool_started', toolUseId: block.id, toolName, nativeToolName: block.name, toolInput }];
          }
          return [];
        });
      default:
        return [];
    }
  };
}
