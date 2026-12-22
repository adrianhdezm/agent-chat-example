import type { Agent, Thread, ThreadAgent, ThreadMessage, ThreadStatus, ThreadToolCall, ThreadTurn } from '@cortex/protocol';

import type { ThreadMessageRow } from './storage/thread-message.schema.ts';
import type { ThreadToolCallRow } from './storage/thread-tool-call.schema.ts';
import type { ThreadTurnRow } from './storage/thread-turn.schema.ts';
import type { ThreadRow } from './storage/thread.schema.ts';

/** What a thread keeps of the agent it is with, from when it begins. */
export function toThreadAgentColumns({ id, name, harness, model, instructions }: Agent) {
  return { agentId: id, agentName: name, harness, model, instructions };
}

/** What says which agent a thread is with. */
export function toThreadAgent({ agentId, agentName, harness }: Pick<ThreadRow, 'agentId' | 'agentName' | 'harness'>): ThreadAgent {
  return { id: agentId, name: agentName, harness };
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
    status
  };
}

export function toThreadMessage({ id, threadId, role, content, seq, commandId, createdAt }: ThreadMessageRow): ThreadMessage {
  return { id, threadId, role, content, seq, commandId, createdAt: createdAt.toISOString() };
}

export function toThreadTurn(row: ThreadTurnRow): ThreadTurn {
  const { outcome, durationMs, inputTokens, cachedInputTokens, outputTokens, seq } = row;
  return { outcome, durationMs, inputTokens, cachedInputTokens, outputTokens, seq };
}

export function toThreadToolCall(row: ThreadToolCallRow): ThreadToolCall {
  const { toolUseId, toolName, nativeToolName, toolInput, status, seq } = row;
  return { toolUseId, toolName, nativeToolName, toolInput, status, seq };
}
