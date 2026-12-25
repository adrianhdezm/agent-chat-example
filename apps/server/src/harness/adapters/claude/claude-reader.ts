import type {
  SDKAssistantMessage,
  SDKMessage,
  SDKPartialAssistantMessage,
  SDKResultMessage,
  SDKSystemMessage,
  SDKUserMessage
} from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';

import { type TokenUsage, type TurnOutcome, tokenUsageSchema, toolInputSchema } from '@cortex/protocol';

import { NO_TOKENS } from '../../harness.constants.ts';
import type { HarnessEvent } from '../../harness.interface.ts';
import { tokensSince } from '../../helpers/token-usage.helper.ts';
import { COMMON_TOOL_NAMES } from './claude.constants.ts';

/**
 * What a Claude session leaves to continue it: the SDK's own id for it, and the tokens it took so far, which the SDK goes on counting
 * from. A session saved before they were has none. `lastMessageId` is where it was when its last turn ended, the SDK's id of the
 * last message of its transcript by then: a later session can go back to there.
 */
export const claudeResumeDataSchema = z.object({
  sessionId: z.uuid(),
  // One saved before the cache writes were counted has none: they are then all part of the next turn's, so that the thread's are right.
  tokensSoFar: tokenUsageSchema
    .extend({ cacheWriteInputTokens: tokenUsageSchema.shape.cacheWriteInputTokens.default(0) })
    .default(NO_TOKENS),
  lastMessageId: z.uuid().optional()
});
export type ClaudeResumeData = z.infer<typeof claudeResumeDataSchema>;

/**
 * Reads the messages of one session, in order, each reduced to what a thread shows of it, which for most kinds is nothing. It keeps
 * the tokens so far, as the SDK gives a running total and a thread shows each turn's own. `resumed` is the session it continues, whose
 * tokens that total has too.
 */
export class ClaudeEventReader {
  #tokensSoFar: TokenUsage;
  #sessionId: string | undefined;
  /** The last message of the session's own transcript so far: a subagent's are in another. */
  #lastMessageId: string | undefined;

  constructor(resumed?: ClaudeResumeData) {
    this.#tokensSoFar = resumed?.tokensSoFar ?? NO_TOKENS;
    this.#sessionId = resumed?.sessionId;
    this.#lastMessageId = resumed?.lastMessageId;
  }

  read(message: SDKMessage): HarnessEvent[] {
    switch (message.type) {
      case 'result':
        return this.#readTurnEnd(message);
      case 'system':
        // The SDK sends its `init` again at the start of every turn.
        return message.subtype === 'init' ? this.#readInit(message) : [];
      case 'stream_event':
        return this.#readTextDelta(message);
      case 'user':
      case 'assistant':
        if (message.parent_tool_use_id === null) {
          this.#lastMessageId = message.uuid ?? this.#lastMessageId;
        }
        return message.type === 'user' ? this.#readToolResults(message) : this.#readReply(message);
      default:
        return [];
    }
  }

  #resumableFrom(id: string): HarnessEvent {
    const data = { sessionId: id, tokensSoFar: this.#tokensSoFar };
    const lastMessageId = this.#lastMessageId;
    return {
      type: 'session_resumable',
      state: { harness: 'claude', data: lastMessageId === undefined ? data : { ...data, lastMessageId } }
    };
  }

  /** A turn starts; the first, and any that names another session, gives what continues the session. */
  #readInit({ session_id: id }: SDKSystemMessage): HarnessEvent[] {
    if (id === this.#sessionId) {
      return [{ type: 'turn_started' }];
    }
    this.#sessionId = id;
    return [this.#resumableFrom(id), { type: 'turn_started' }];
  }

  #readTurnEnd(result: SDKResultMessage): HarnessEvent[] {
    // The tokens of every model the agent used so far. The result's own `usage` leaves out a reply that was stopped.
    const total = Object.values(result.modelUsage).reduce<TokenUsage>(
      (sum, usage) => ({
        inputTokens: sum.inputTokens + usage.inputTokens + usage.cacheReadInputTokens + usage.cacheCreationInputTokens,
        cachedInputTokens: sum.cachedInputTokens + usage.cacheReadInputTokens,
        cacheWriteInputTokens: sum.cacheWriteInputTokens + usage.cacheCreationInputTokens,
        outputTokens: sum.outputTokens + usage.outputTokens
      }),
      NO_TOKENS
    );
    const tokens = tokensSince(this.#tokensSoFar, total);
    this.#tokensSoFar = total;
    const turn = { outcome: this.#readOutcome(result), durationMs: result.duration_ms, ...tokens };
    const resumable = this.#sessionId === undefined ? [] : [this.#resumableFrom(this.#sessionId)];
    return [...resumable, { type: 'turn_ended', turn }];
  }

  #readOutcome({ subtype, is_error: isError, terminal_reason: reason }: SDKResultMessage): TurnOutcome {
    if (subtype === 'success') {
      // A request the API refused, such as for bad credentials, ends a turn as a success that is an error.
      return isError ? 'failed' : 'completed';
    }
    // The SDK counts an interrupted turn as an error, and only tells it apart here.
    return reason === 'aborted_streaming' || reason === 'aborted_tools' ? 'stopped' : 'failed';
  }

  #readTextDelta({ event, parent_tool_use_id: parent }: SDKPartialAssistantMessage): HarnessEvent[] {
    // A subagent's reply is not the thread's.
    if (parent !== null || event.type !== 'content_block_delta' || event.delta.type !== 'text_delta') {
      return [];
    }
    return [{ type: 'text_delta', text: event.delta.text }];
  }

  #readToolResults({ message }: Pick<SDKUserMessage, 'message'>): HarnessEvent[] {
    if (typeof message.content === 'string') {
      return [];
    }
    return message.content.flatMap((block): HarnessEvent[] =>
      block.type === 'tool_result' ? [{ type: 'tool_finished', toolUseId: block.tool_use_id, isError: block.is_error ?? false }] : []
    );
  }

  #readReply({ message }: SDKAssistantMessage): HarnessEvent[] {
    return message.content.flatMap((block): HarnessEvent[] => {
      if (block.type === 'text' && block.text.trim() !== '') {
        return [{ type: 'text', text: block.text }];
      }
      if (block.type === 'tool_use') {
        const toolInput = toolInputSchema.safeParse(block.input).data ?? {};
        // One of an MCP server is named for that too, as `mcp__github__search`. No name of a server has two underscores.
        const ofServer = block.name.replace(/^mcp__(.+?)__/, '$1: ');
        const toolName = COMMON_TOOL_NAMES[block.name] ?? ofServer;
        return [{ type: 'tool_started', toolUseId: block.id, toolName, nativeToolName: block.name, toolInput }];
      }
      return [];
    });
  }
}
