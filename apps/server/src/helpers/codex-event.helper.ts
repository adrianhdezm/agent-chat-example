import type { ThreadEvent, ThreadItem } from '@openai/codex-sdk';

import type { CommonToolName, TokenUsage, ToolInput } from '@agent-chat/protocol';

import type { AgentEvent } from '../models/agent.model.ts';

const NO_TOKENS: TokenUsage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };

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
      return { toolName: 'bash', toolInput: { command: item.command }, isError: item.status === 'failed' };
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

/**
 * Reads the events of one Codex session, across its turns, each reduced to what a thread shows of it. `resumedThreadId` is the
 * thread the session asked to continue: one with another id has started in its place, as Codex no longer had it.
 */
export function createCodexEventReader(resumedThreadId?: string): (event: ThreadEvent) => AgentEvent[] {
  let threadId = resumedThreadId;
  let turnStartedAt = Date.now();
  /** Codex can say a turn failed twice, as an `error` and a `turn.failed`. */
  let hasTurnEnded = false;
  const startedTools = new Set<string>();

  const readThreadStarted = (id: string): AgentEvent[] => {
    if (id === threadId) {
      return [];
    }
    const wasLost = threadId !== undefined;
    threadId = id;
    const resumable: AgentEvent = { type: 'session_resumable', state: { harness: 'codex', data: { threadId: id } } };
    return wasLost ? [{ type: 'session_reset' }, resumable] : [resumable];
  };

  const readItemStarted = (item: ThreadItem): AgentEvent[] => {
    const call = toolCallOf(item);
    if (!call || startedTools.has(item.id)) {
      return [];
    }
    startedTools.add(item.id);
    const nativeToolName = item.type;
    return [{ type: 'tool_started', toolUseId: item.id, toolName: call.toolName, nativeToolName, toolInput: call.toolInput }];
  };

  const readItemCompleted = (item: ThreadItem): AgentEvent[] => {
    if (item.type === 'agent_message') {
      return item.text.trim() === '' ? [] : [{ type: 'text', text: item.text }];
    }
    const call = toolCallOf(item);
    if (!call) {
      return [];
    }
    // Some items, such as file changes, come only once they are done.
    const started = readItemStarted(item);
    startedTools.delete(item.id);
    return [...started, { type: 'tool_finished', toolUseId: item.id, isError: call.isError }];
  };

  const turnEnded = (outcome: 'completed' | 'failed', tokens: TokenUsage): AgentEvent[] => {
    if (hasTurnEnded) {
      return [];
    }
    hasTurnEnded = true;
    return [{ type: 'turn_ended', turn: { outcome, durationMs: Date.now() - turnStartedAt, ...tokens } }];
  };

  return (event) => {
    switch (event.type) {
      case 'thread.started':
        return readThreadStarted(event.thread_id);
      case 'turn.started':
        turnStartedAt = Date.now();
        hasTurnEnded = false;
        return [{ type: 'turn_started' }];
      case 'item.started':
        return readItemStarted(event.item);
      case 'item.completed':
        return readItemCompleted(event.item);
      case 'turn.completed': {
        // Codex counts the turn's own tokens; its input counts the cached part too, as ours does.
        const { input_tokens: inputTokens, cached_input_tokens: cachedInputTokens, output_tokens: outputTokens } = event.usage;
        return turnEnded('completed', { inputTokens, cachedInputTokens, outputTokens });
      }
      case 'turn.failed':
      case 'error':
        return turnEnded('failed', NO_TOKENS);
      default:
        return [];
    }
  };
}
