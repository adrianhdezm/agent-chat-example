import type { Thread, ThreadAgent, ThreadEnvironment, ThreadMessage, ThreadStatus, ThreadToolCall, ThreadTurn } from '@cortex/protocol';

import type { ThreadMessageRow } from '../db/schemas/thread-message.schema.ts';
import type { ThreadToolCallRow } from '../db/schemas/thread-tool-call.schema.ts';
import type { ThreadTurnRow } from '../db/schemas/thread-turn.schema.ts';
import type { ThreadRow } from '../db/schemas/thread.schema.ts';
import type { AgentProfile, Place } from '../models/agent.model.ts';
import { AGENT_INSTRUCTIONS } from '../models/instructions.model.ts';

const TITLE_LENGTH = 50;

/** The title of a thread that was given none, from its first message. */
export function titleFrom(content: string): string {
  return content.length > TITLE_LENGTH ? `${content.slice(0, TITLE_LENGTH)}...` : content;
}

/** What an agent is told of the network, which it would otherwise find out by trying. */
function networkText(websites: readonly string[]): string {
  const reached =
    websites.length === 0 ? 'Your commands have no network' : `Your commands reach only these websites: ${websites.join(', ')}`;
  return `${reached}. They cannot open a port either, so do not start a server. Your own web tools are not limited by this.`;
}

/** What an agent that cannot change files is told of where they are; another one starts among them. */
function readOnlyText(files: string): string {
  return `You can read files and run commands, and you cannot change the files you work on: they are in ${files}. Your own working folder is for notes. Say what should change, and leave it to others to change it.`;
}

/** The agent of a thread for its harness: told what it is, then where it is, and what its commands can do and reach now. */
export function toAgentProfile({ model, instructions, environmentText, canWrite }: ThreadRow, { files, websites }: Place): AgentProfile {
  const parts = [instructions || AGENT_INSTRUCTIONS, environmentText, canWrite ? '' : readOnlyText(files), networkText(websites)];
  return { model, instructions: parts.filter((text) => text !== '').join('\n\n'), canWrite };
}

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

export function toThread(row: ThreadRow, status: ThreadStatus, branch: string | null): Thread {
  const { id, title, createdAt, updatedAt, inputTokens, cachedInputTokens, outputTokens, workingCopyId } = row;
  return {
    id,
    title,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
    usage: { inputTokens, cachedInputTokens, outputTokens },
    agent: toThreadAgent(row),
    environment: toThreadEnvironment(row),
    branch,
    workingCopyId,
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
