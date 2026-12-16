import { z } from 'zod';

import { type CommonToolName, type TokenUsage, type ToolInput, tokenUsageSchema, toolInputSchema } from '@agent-chat/protocol';

import type { AgentEvent } from '../models/agent.model.ts';
import type { CodexResumeData } from './codex-event.helper.ts';
import { NO_TOKENS, tokensSince } from './token-usage.helper.ts';

const statusSchema = z.enum(['inProgress', 'completed', 'failed', 'declined']);

/** The items a thread shows; the rest, such as reasoning, do not parse. */
const itemSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('agentMessage'), id: z.string(), text: z.string() }),
  z.object({ type: z.literal('commandExecution'), id: z.string(), command: z.string(), status: statusSchema }),
  z.object({
    type: z.literal('fileChange'),
    id: z.string(),
    changes: z.array(z.object({ path: z.string(), kind: z.object({ type: z.enum(['add', 'update', 'delete']) }) })),
    status: statusSchema
  }),
  z.object({ type: z.literal('webSearch'), id: z.string(), query: z.string() }),
  z.object({
    type: z.literal('mcpToolCall'),
    id: z.string(),
    server: z.string(),
    tool: z.string(),
    arguments: z.unknown(),
    status: statusSchema
  })
]);
type Item = z.infer<typeof itemSchema>;
type Tool = Exclude<Item, { type: 'agentMessage' }>;

/** The notifications a thread needs, with the fields it needs of them. */
const notificationSchema = z.discriminatedUnion('method', [
  z.object({ method: z.literal('turn/started'), params: z.object({ threadId: z.string() }) }),
  z.object({ method: z.literal('item/agentMessage/delta'), params: z.object({ threadId: z.string(), delta: z.string() }) }),
  z.object({ method: z.literal('item/started'), params: z.object({ threadId: z.string(), item: itemSchema }) }),
  z.object({ method: z.literal('item/completed'), params: z.object({ threadId: z.string(), item: itemSchema }) }),
  z.object({
    method: z.literal('thread/tokenUsage/updated'),
    params: z.object({ threadId: z.string(), tokenUsage: z.object({ total: tokenUsageSchema }) })
  }),
  z.object({
    method: z.literal('turn/completed'),
    params: z.object({
      threadId: z.string(),
      turn: z.object({ status: z.enum(['completed', 'interrupted', 'failed']), durationMs: z.number().nullable() })
    })
  })
]);
type Notification = z.infer<typeof notificationSchema>;
type CompletedTurn = Extract<Notification, { method: 'turn/completed' }>['params']['turn'];

const CHANGE_KIND = { add: 'added', update: 'updated', delete: 'deleted' } as const;
const OUTCOME = { completed: 'completed', interrupted: 'stopped', failed: 'failed' } as const;

interface ToolCall {
  readonly toolName: CommonToolName | (string & {});
  readonly toolInput: ToolInput;
}

/** The tool call an item is, under its common name. */
function toolCallOf(item: Tool): ToolCall {
  switch (item.type) {
    case 'commandExecution':
      return { toolName: 'bash', toolInput: { command: item.command } };
    case 'fileChange':
      return {
        toolName: 'fileChange',
        toolInput: { changes: item.changes.map(({ path, kind }) => ({ path, kind: CHANGE_KIND[kind.type] })) }
      };
    case 'webSearch':
      return { toolName: 'webSearch', toolInput: { query: item.query } };
    case 'mcpToolCall':
      return { toolName: `${item.server}.${item.tool}`, toolInput: toolInputSchema.safeParse(item.arguments).data ?? {} };
  }
}

/** Reads the items of a turn, a reply or a tool call each, as they start and as they are done. */
function createItemReader() {
  const startedTools = new Set<string>();

  const start = (item: Tool): AgentEvent[] => {
    if (startedTools.has(item.id)) {
      return [];
    }
    startedTools.add(item.id);
    return [{ type: 'tool_started', toolUseId: item.id, nativeToolName: item.type, ...toolCallOf(item) }];
  };

  const started = (item: Item): AgentEvent[] => {
    // What a search is for is only known once it is done.
    const isUnknownSearch = item.type === 'webSearch' && item.query === '';
    return item.type === 'agentMessage' || isUnknownSearch ? [] : start(item);
  };

  const completed = (item: Item): AgentEvent[] => {
    if (item.type === 'agentMessage') {
      return item.text.trim() === '' ? [] : [{ type: 'text', text: item.text }];
    }
    const begun = start(item);
    startedTools.delete(item.id);
    const isError = 'status' in item && (item.status === 'failed' || item.status === 'declined');
    return [...begun, { type: 'tool_finished', toolUseId: item.id, isError }];
  };

  return { started, completed };
}

/**
 * Reads what `codex app-server` says of one thread, across its turns, each reduced to what a thread shows of it. It passes over the
 * other threads the server runs, such as those of subagents. `resumed` is the thread the session asked to continue.
 */
export function createCodexNotificationReader(resumed?: CodexResumeData) {
  let threadId = resumed?.threadId;
  let tokensSoFar = resumed?.tokensSoFar ?? NO_TOKENS;
  /** The thread's tokens as last given, which comes several times in a turn. */
  let total: TokenUsage = tokensSoFar;
  const items = createItemReader();

  const resumableFrom = (id: string): AgentEvent => ({
    type: 'session_resumable',
    state: { harness: 'codex', data: { threadId: id, tokensSoFar } }
  });

  /** The thread that was opened: another than the one to continue when Codex no longer had that. */
  const opened = (id: string): AgentEvent[] => {
    if (id === threadId) {
      return [];
    }
    const wasLost = threadId !== undefined;
    threadId = id;
    tokensSoFar = NO_TOKENS;
    total = NO_TOKENS;
    const resumable = resumableFrom(id);
    return wasLost ? [{ type: 'session_reset' }, resumable] : [resumable];
  };

  const turnCompleted = (id: string, { status, durationMs }: CompletedTurn): AgentEvent[] => {
    const tokens = tokensSince(tokensSoFar, total);
    tokensSoFar = total;
    return [resumableFrom(id), { type: 'turn_ended', turn: { outcome: OUTCOME[status], durationMs: durationMs ?? 0, ...tokens } }];
  };

  const read = (json: unknown): AgentEvent[] => {
    const notification = notificationSchema.safeParse(json).data;
    if (notification === undefined || notification.params.threadId !== threadId) {
      return [];
    }
    switch (notification.method) {
      case 'turn/started':
        return [{ type: 'turn_started' }];
      case 'item/agentMessage/delta':
        return [{ type: 'text_delta', text: notification.params.delta }];
      case 'item/started':
        return items.started(notification.params.item);
      case 'item/completed':
        return items.completed(notification.params.item);
      case 'thread/tokenUsage/updated':
        total = notification.params.tokenUsage.total;
        return [];
      case 'turn/completed':
        return turnCompleted(threadId, notification.params.turn);
    }
  };

  return { opened, read };
}
