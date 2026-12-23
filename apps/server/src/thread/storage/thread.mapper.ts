import { type Agent, type ModelId, type Thread, type ThreadAgent, type ThreadStatus, effortSchema, isModelOf } from '@cortex/protocol';

import type { ThreadAgentInput, ThreadModel } from './thread.schema.ts';

/** What a thread keeps of the agent it is with, from when it begins. */
export function toThreadAgentInput({ id, name, harness, model, effort, instructions }: Agent): ThreadAgentInput {
  return { agentId: id, agentName: name, harness, model, effort, instructions };
}

/** What says which agent a thread is with. */
export function toThreadAgent({ agentId, agentName, harness }: Pick<ThreadModel, 'agentId' | 'agentName' | 'harness'>): ThreadAgent {
  return { id: agentId, name: agentName, harness };
}

/**
 * The model a thread's next turn runs on, by name. `harnessModel` is the one its harness runs a thread on that names none, or none
 * it still has.
 */
export function toTurnModel({ harness, model }: Pick<ThreadModel, 'harness' | 'model'>, harnessModel: ModelId): ModelId {
  return model !== null && isModelOf(harness, model) ? model : harnessModel;
}

/** A thread as the clients get it, with the model of its next turn: see `toTurnModel`. */
export function toThread(thread: ThreadModel, status: ThreadStatus, harnessModel: ModelId): Thread {
  const { id, title, createdAt, updatedAt, inputTokens, cachedInputTokens, outputTokens } = thread;
  return {
    id,
    title,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
    usage: { inputTokens, cachedInputTokens, outputTokens },
    agent: toThreadAgent(thread),
    model: toTurnModel(thread, harnessModel),
    effort: effortSchema.safeParse(thread.effort).data ?? null,
    status
  };
}
