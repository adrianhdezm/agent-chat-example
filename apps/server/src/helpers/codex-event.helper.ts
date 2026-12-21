import { z } from 'zod';

import type { CodexEvent, ThreadItem, ThreadTokenUsage, Turn } from '@cortex/codex-agent';
import { type CommonToolName, type TokenUsage, type ToolInput, type TurnOutcome, tokenUsageSchema } from '@cortex/protocol';

import type { HarnessEvent } from '../models/harness.model.ts';
import { withoutShell } from './shell-command.helper.ts';
import { NO_TOKENS, tokensSince } from './token-usage.helper.ts';

/**
 * What a Codex session leaves to continue it: the id of its Codex thread, and the tokens the thread took so far, which Codex goes on
 * counting from.
 */
export const codexResumeDataSchema = z.object({ threadId: z.string().min(1), tokensSoFar: tokenUsageSchema });
export type CodexResumeData = z.infer<typeof codexResumeDataSchema>;

interface ToolCall {
  readonly toolName: CommonToolName | (string & {});
  readonly toolInput: ToolInput;
  /** Whether it ended as a failure, once it has. */
  readonly isError: boolean;
}

/** The tool call an item is, under its common name; null for items that are not, such as the reply or Codex's reasoning. */
function toolCallOf(item: ThreadItem): ToolCall | null {
  switch (item.type) {
    case 'commandExecution':
      return {
        toolName: 'bash',
        toolInput: { command: withoutShell(item.command) },
        isError: item.status === 'failed' || item.status === 'declined'
      };
    case 'fileChange': {
      const changes = item.changes.map(({ path, kind }) => ({ path, kind: CHANGE_KIND[kind.type] }));
      return { toolName: 'fileChange', toolInput: { changes }, isError: item.status === 'failed' || item.status === 'declined' };
    }
    case 'webSearch':
      return { toolName: 'webSearch', toolInput: { query: item.query }, isError: false };
    case 'mcpToolCall': {
      const toolInput =
        typeof item.arguments === 'object' && item.arguments !== null && !Array.isArray(item.arguments) ? { ...item.arguments } : {};
      return { toolName: `${item.server}.${item.tool}`, toolInput, isError: item.status === 'failed' };
    }
    default:
      return null;
  }
}

const CHANGE_KIND = { add: 'added', update: 'updated', delete: 'deleted' } as const;

/** How a turn that has ended is shown: the app server's `interrupted` is a turn someone stopped. */
const OUTCOME: Record<Exclude<Turn['status'], 'inProgress'>, TurnOutcome> = {
  completed: 'completed',
  interrupted: 'stopped',
  failed: 'failed'
};

/** Reads the items of a turn, a reply or a tool call each, as they start, as the reply is written, and as they are done. */
function createItemReader() {
  const startedTools = new Set<string>();
  /** What each reply that is being written has so far, by its item's id. */
  const replies = new Map<string, string>();

  const start = (item: ThreadItem): HarnessEvent[] => {
    const call = toolCallOf(item);
    if (!call || startedTools.has(item.id)) {
      return [];
    }
    startedTools.add(item.id);
    const nativeToolName = item.type;
    return [{ type: 'tool_started', toolUseId: item.id, toolName: call.toolName, nativeToolName, toolInput: call.toolInput }];
  };

  const started = (item: ThreadItem): HarnessEvent[] => {
    // Codex says what a search is for only once it is done: it is shown then, rather than for good without it.
    const isUnknownSearch = item.type === 'webSearch' && item.query === '';
    return isUnknownSearch ? [] : start(item);
  };

  const delta = (itemId: string, text: string): HarnessEvent[] => {
    replies.set(itemId, (replies.get(itemId) ?? '') + text);
    return [{ type: 'text_delta', text }];
  };

  const completed = (item: ThreadItem): HarnessEvent[] => {
    if (item.type === 'agentMessage') {
      replies.delete(item.id);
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

  /** What the replies of a turn that ended before they were done had written, kept as they were shown. */
  const unfinished = (): HarnessEvent[] => {
    const texts = [...replies.values()].filter((text) => text.trim() !== '');
    replies.clear();
    return texts.map((text) => ({ type: 'text', text }));
  };

  return { started, delta, completed, unfinished };
}

/** The tokens of the thread so far; the input counts the cached part too, as ours does. */
function readTokensSoFar({ total }: ThreadTokenUsage): TokenUsage {
  return { inputTokens: total.inputTokens, cachedInputTokens: total.cachedInputTokens, outputTokens: total.outputTokens };
}

/**
 * Reads the events of one Codex session, across its turns, each reduced to what a thread shows of it. `resumed` is the thread the
 * session asked to continue: one with another id has started in its place, as Codex no longer had it. Codex gives the tokens of the
 * thread so far as it goes, and each turn is given what it added, however it ended.
 */
export function createCodexEventReader(resumed?: CodexResumeData): (event: CodexEvent) => HarnessEvent[] {
  let threadId = resumed?.threadId;
  let tokensSoFar = resumed?.tokensSoFar ?? NO_TOKENS;
  let latestTotal = tokensSoFar;
  let turnStartedAt = Date.now();
  let items = createItemReader();
  /** The turns that are over. Codex still says when a command that one left running ends, which is part of no turn by then. */
  const endedTurns = new Set<string>();

  const resumableFrom = (id: string): HarnessEvent => ({
    type: 'session_resumable',
    state: { harness: 'codex', data: { threadId: id, tokensSoFar } }
  });

  const readThreadStarted = (id: string, wasLost: boolean): HarnessEvent[] => {
    if (id === threadId && !wasLost) {
      return [];
    }
    threadId = id;
    tokensSoFar = NO_TOKENS;
    latestTotal = NO_TOKENS;
    const resumable = resumableFrom(id);
    return wasLost ? [{ type: 'session_reset' }, resumable] : [resumable];
  };

  /** Why a turn failed comes as the last thing said, as Claude gives it: so it is kept with the thread. */
  const readTurnCompleted = ({ status, error }: Turn): HarnessEvent[] => {
    const tokens = tokensSince(tokensSoFar, latestTotal);
    tokensSoFar = latestTotal;
    const outcome = status === 'inProgress' ? 'completed' : OUTCOME[status];
    const reason: HarnessEvent[] =
      outcome === 'failed' && error && error.message.trim() !== '' ? [{ type: 'text', text: error.message }] : [];
    const resumable = threadId === undefined ? [] : [resumableFrom(threadId)];
    const ended: HarnessEvent = { type: 'turn_ended', turn: { outcome, durationMs: Date.now() - turnStartedAt, ...tokens } };
    return [...items.unfinished(), ...reason, ...resumable, ended];
  };

  return (event) => {
    switch (event.method) {
      case 'query/started':
        return readThreadStarted(event.params.thread.id, event.params.resumeError !== null);
      case 'turn/started':
        turnStartedAt = Date.now();
        // A stopped turn leaves items that never completed.
        items = createItemReader();
        return [{ type: 'turn_started' }];
      case 'item/started':
        return endedTurns.has(event.params.turnId) ? [] : items.started(event.params.item);
      case 'item/agentMessage/delta':
        return endedTurns.has(event.params.turnId) ? [] : items.delta(event.params.itemId, event.params.delta);
      case 'item/completed':
        return endedTurns.has(event.params.turnId) ? [] : items.completed(event.params.item);
      case 'thread/tokenUsage/updated':
        latestTotal = readTokensSoFar(event.params.tokenUsage);
        return [];
      case 'turn/completed':
        endedTurns.add(event.params.turn.id);
        return readTurnCompleted(event.params.turn);
      case 'error':
        // Codex says so each time it tries again; the last failure ends the turn, which says why.
        return event.params.willRetry ? [{ type: 'trouble', message: event.params.error.message }] : [];
      default:
        return [];
    }
  };
}
