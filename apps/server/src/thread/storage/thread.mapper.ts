import type { Agent, Thread, ThreadAgent, ThreadStatus } from '@cortex/protocol';

import type { ThreadAgentInput, ThreadModel } from './thread.schema.ts';

/** What a thread keeps of the agent it is with, from when it begins. */
export function toThreadAgentInput({ id, name, harness, model, instructions }: Agent): ThreadAgentInput {
  return { agentId: id, agentName: name, harness, model, instructions };
}

/** What says which agent a thread is with. */
export function toThreadAgent({ agentId, agentName, harness }: Pick<ThreadModel, 'agentId' | 'agentName' | 'harness'>): ThreadAgent {
  return { id: agentId, name: agentName, harness };
}

export function toThread(model: ThreadModel, status: ThreadStatus): Thread {
  const { id, title, createdAt, updatedAt, inputTokens, cachedInputTokens, outputTokens } = model;
  return {
    id,
    title,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
    usage: { inputTokens, cachedInputTokens, outputTokens },
    agent: toThreadAgent(model),
    status
  };
}
