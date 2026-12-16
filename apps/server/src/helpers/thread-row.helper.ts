import type { Thread, ThreadAgent, ThreadEnvironment, ThreadMessage, ThreadStatus, ThreadToolCall, ThreadTurn } from '@cortex/protocol';

import type { ThreadMessageRow } from '../db/schemas/thread-message.schema.ts';
import type { ThreadToolCallRow } from '../db/schemas/thread-tool-call.schema.ts';
import type { ThreadTurnRow } from '../db/schemas/thread-turn.schema.ts';
import type { ThreadRow } from '../db/schemas/thread.schema.ts';

/** Whether the agent ended a turn that nobody has seen, since the thread was last open. */
export function hasUnseenEnd({ lastFinishedAt, lastSeenAt }: Pick<ThreadRow, 'lastFinishedAt' | 'lastSeenAt'>): boolean {
  return lastFinishedAt !== null && (lastSeenAt === null || lastFinishedAt > lastSeenAt);
}

/** What says which agent a thread is with. */
export function toThreadAgent({ agentId, agentName, harness }: Pick<ThreadRow, 'agentId' | 'agentName' | 'harness'>): ThreadAgent {
  return { id: agentId, name: agentName, harness };
}

function toThreadEnvironment({ environmentId, environmentName }: ThreadRow): ThreadEnvironment | null {
  return environmentId === null || environmentName === null ? null : { id: environmentId, name: environmentName };
}

export function toThread(row: ThreadRow, status: ThreadStatus): Thread {
  const { id, title, createdAt, updatedAt, inputTokens, cachedInputTokens, outputTokens } = row;
  return {
    id,
    title,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
    usage: { inputTokens, cachedInputTokens, outputTokens },
    agent: toThreadAgent(row),
    environment: toThreadEnvironment(row),
    status
  };
}

export function toThreadMessage({ id, threadId, role, content, createdAt }: ThreadMessageRow): ThreadMessage {
  return { id, threadId, role, content, createdAt: createdAt.toISOString() };
}

export function toThreadTurn(row: ThreadTurnRow): ThreadTurn {
  const { outcome, durationMs, inputTokens, cachedInputTokens, outputTokens, lastMessageId } = row;
  return { outcome, durationMs, inputTokens, cachedInputTokens, outputTokens, lastMessageId };
}

export function toThreadToolCall(row: ThreadToolCallRow): ThreadToolCall {
  const { toolUseId, toolName, nativeToolName, toolInput, status, lastMessageId, turnsBefore } = row;
  return { toolUseId, toolName, nativeToolName, toolInput, status, lastMessageId, turnsBefore };
}
