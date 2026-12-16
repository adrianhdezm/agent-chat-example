import type { ThreadEvent, ThreadItem, Usage } from '@openai/codex-sdk';
import { z } from 'zod';

import { type CommonToolName, type TokenUsage, type ToolInput, tokenUsageSchema } from '@agent-chat/protocol';

import type { AgentEvent } from '../models/agent.model.ts';
import { withoutShell } from './shell-command.helper.ts';
import { NO_TOKENS, tokensSince } from './token-usage.helper.ts';

/**
 * What a Codex session leaves to continue it: the id of its Codex thread, and the tokens the thread took so far, which Codex goes on
 * counting from.
 */
export const codexResumeDataSchema = z.object({ threadId: z.string().min(1), tokensSoFar: tokenUsageSchema });
export type CodexResumeData = z.infer<typeof codexResumeDataSchema>;

const CHANGE_KIND = { add: 'added', update: 'updated', delete: 'deleted' } as const;

interface ToolCall {
  readonly toolName: CommonToolName | (string & {});
  readonly toolInput: ToolInput;
  /** Whether it ended as a failure, once it has. */
  readonly isError: boolean;
}

/** The tool call an item is, under its common name; null for items that are not, such as the reply or Codex's reasoning. */
function toolCallOf(item: ThreadItem): ToolCall | null {
  switch (item.type) {
    case 'command_execution':
      return { toolName: 'bash', toolInput: { command: withoutShell(item.command) }, isError: item.status === 'failed' };
    case 'file_change': {
      const changes = item.changes.map(({ path, kind }) => ({ path, kind: CHANGE_KIND[kind] }));
      return { toolName: 'fileChange', toolInput: { changes }, isError: item.status === 'failed' };
    }
    case 'web_search':
      return { toolName: 'webSearch', toolInput: { query: item.query }, isError: false };
    case 'mcp_tool_call': {
      const toolInput = typeof item.arguments === 'object' && item.arguments !== null ? { ...item.arguments } : {};
      return { toolName: `${item.server}.${item.tool}`, toolInput, isError: item.status === 'failed' };
    }
    default:
      return null;
  }
}

/** Reads the items of a turn, a reply or a tool call each, as they start and as they are done. */
function createItemReader() {
  const startedTools = new Set<string>();

  const start = (item: ThreadItem): AgentEvent[] => {
    const call = toolCallOf(item);
    if (!call || startedTools.has(item.id)) {
      return [];
    }
    startedTools.add(item.id);
    const nativeToolName = item.type;
    return [{ type: 'tool_started', toolUseId: item.id, toolName: call.toolName, nativeToolName, toolInput: call.toolInput }];
  };

  const started = (item: ThreadItem): AgentEvent[] => {
    // Codex says what a search is for only once it is done: it is shown then, rather than for good without it.
    const isUnknownSearch = item.type === 'web_search' && item.query === '';
    return isUnknownSearch ? [] : start(item);
  };

  const completed = (item: ThreadItem): AgentEvent[] => {
    if (item.type === 'agent_message') {
      return item.text.trim() === '' ? [] : [{ type: 'text', text: item.text }];
    }
    const call = toolCallOf(item);
    if (!call) {
      return [];
    }
    // Some items, such as file changes, come only once they are done.
    const begun = start(item);
    startedTools.delete(item.id);
    return [...begun, { type: 'tool_finished', toolUseId: item.id, isError: call.isError }];
  };

  return { started, completed };
}

/** The tokens of the thread so far; the input counts the cached part too, as ours does. */
function readTokensSoFar(usage: Usage): TokenUsage {
  return { inputTokens: usage.input_tokens, cachedInputTokens: usage.cached_input_tokens, outputTokens: usage.output_tokens };
}

/**
 * Reads the events of one Codex session, across its turns, each reduced to what a thread shows of it. `resumed` is the thread the
 * session asked to continue: one with another id has started in its place, as Codex no longer had it. Codex gives the tokens of the
 * thread so far, and only as a turn completes: those of a turn that was stopped or failed count with the next.
 */
export function createCodexEventReader(resumed?: CodexResumeData): (event: ThreadEvent) => AgentEvent[] {
  let threadId = resumed?.threadId;
  let tokensSoFar = resumed?.tokensSoFar ?? NO_TOKENS;
  let turnStartedAt = Date.now();
  /** Codex can say a turn failed twice, as an `error` and a `turn.failed`. */
  let hasTurnEnded = false;
  let items = createItemReader();

  const resumableFrom = (id: string): AgentEvent => ({
    type: 'session_resumable',
    state: { harness: 'codex', data: { threadId: id, tokensSoFar } }
  });

  const readThreadStarted = (id: string): AgentEvent[] => {
    if (id === threadId) {
      return [];
    }
    const wasLost = threadId !== undefined;
    threadId = id;
    tokensSoFar = NO_TOKENS;
    const resumable = resumableFrom(id);
    return wasLost ? [{ type: 'session_reset' }, resumable] : [resumable];
  };

  const turnEnded = (outcome: 'completed' | 'failed', tokens: TokenUsage): AgentEvent[] => {
    if (hasTurnEnded) {
      return [];
    }
    hasTurnEnded = true;
    return [{ type: 'turn_ended', turn: { outcome, durationMs: Date.now() - turnStartedAt, ...tokens } }];
  };

  /** Why comes as the last thing said, as Claude gives it: so it is kept with the thread. */
  const readFailure = (message: string): AgentEvent[] => {
    const ended = turnEnded('failed', NO_TOKENS);
    return ended.length === 0 || message.trim() === '' ? ended : [{ type: 'text', text: message }, ...ended];
  };

  const readTurnCompleted = (usage: Usage): AgentEvent[] => {
    const total = readTokensSoFar(usage);
    const tokens = tokensSince(tokensSoFar, total);
    tokensSoFar = total;
    const resumable = threadId === undefined ? [] : [resumableFrom(threadId)];
    return [...resumable, ...turnEnded('completed', tokens)];
  };

  return (event) => {
    switch (event.type) {
      case 'thread.started':
        return readThreadStarted(event.thread_id);
      case 'turn.started':
        turnStartedAt = Date.now();
        hasTurnEnded = false;
        // Codex starts the ids of its items again, and a stopped turn leaves some that never completed.
        items = createItemReader();
        return [{ type: 'turn_started' }];
      case 'item.started':
        return items.started(event.item);
      case 'item.completed':
        return items.completed(event.item);
      case 'turn.completed':
        return readTurnCompleted(event.usage);
      case 'turn.failed':
        return readFailure(event.error.message);
      case 'error':
        return readFailure(event.message);
      default:
        return [];
    }
  };
}
