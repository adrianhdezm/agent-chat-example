import type { Thread, ThreadAgent, ThreadMessage, ThreadStatus, ThreadToolCall, ThreadTurn } from '@cortex/protocol';

import type { ThreadMessageRow } from '../db/schemas/thread-message.schema.ts';
import type { ThreadToolCallRow } from '../db/schemas/thread-tool-call.schema.ts';
import type { ThreadTurnRow } from '../db/schemas/thread-turn.schema.ts';
import type { ThreadRow } from '../db/schemas/thread.schema.ts';
import type { AgentProfile } from '../models/harness.model.ts';
import { AGENT_INSTRUCTIONS } from '../models/instructions.model.ts';

const TITLE_LENGTH = 50;

/** The title of a thread that was given none, from its first message. */
export function titleFrom(content: string): string {
  return content.length > TITLE_LENGTH ? `${content.slice(0, TITLE_LENGTH)}...` : content;
}

/** What an agent is told of the network, which it would otherwise find out by trying. */
const NETWORK_TEXT =
  'Your commands have no network. They cannot open a port either, so do not start a server. Your own web tools are not limited by this.';

/** The agent of a thread for its harness: told what it is, then what its commands cannot reach. */
export function toAgentProfile({ model, instructions }: ThreadRow): AgentProfile {
  return { model, instructions: `${instructions || AGENT_INSTRUCTIONS}\n\n${NETWORK_TEXT}` };
}

/** Whether the agent ended a turn that nobody has seen, since the thread was last open. */
export function hasUnseenEnd({ lastFinishedAt, lastSeenAt }: Pick<ThreadRow, 'lastFinishedAt' | 'lastSeenAt'>): boolean {
  return lastFinishedAt !== null && (lastSeenAt === null || lastFinishedAt > lastSeenAt);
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
