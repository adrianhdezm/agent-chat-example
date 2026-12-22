import type { z } from 'zod';

import type { Agent, Thread, ThreadAgent, ThreadStatus } from '@cortex/protocol';

import type { createThreadInputSchema, selectThreadSchema, threadIdInputSchema, updateThreadInputSchema } from './thread.schema.ts';

/** A thread, as it is saved. */
export type ThreadModel = z.infer<typeof selectThreadSchema>;
export type ThreadIdInput = z.infer<typeof threadIdInputSchema>;
export type CreateThreadInput = z.infer<typeof createThreadInputSchema>;
/** What a thread has of its agent. */
export type ThreadAgentInput = Pick<CreateThreadInput, 'agentId' | 'agentName' | 'harness' | 'model' | 'instructions'>;
export type ThreadOfAgentInput = Pick<ThreadModel, 'agentId' | 'harness'>;
export type UpdateThreadInput = z.infer<typeof updateThreadInputSchema>;

/** What a thread keeps of the agent it is with, from when it begins. */
export function toThreadAgentColumns({ id, name, harness, model, instructions }: Agent) {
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
