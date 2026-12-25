import { type Agent, type ModelId, type Thread, type ThreadAgent, type ThreadStatus, effortSchema, isModelOf } from '@cortex/protocol';

import { toThreadSkill } from './thread-skill.mapper.ts';
import type { ThreadSkillSummary } from './thread-skill.schema.ts';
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

/** What a thread has besides its row, for the clients: how it is by now, the model its harness runs unnamed, and its skills. */
export interface ThreadDetails {
  readonly status: ThreadStatus;
  /** See `toTurnModel`. */
  readonly harnessModel: ModelId;
  readonly skills: readonly ThreadSkillSummary[];
}

/** A thread as the clients get it, with the model of its next turn: see `toTurnModel`. */
export function toThread(thread: ThreadModel, { status, harnessModel, skills }: ThreadDetails): Thread {
  const { id, title, projectId, createdAt, updatedAt, inputTokens, cachedInputTokens, cacheWriteInputTokens, outputTokens } = thread;
  return {
    id,
    title,
    projectId,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
    usage: { inputTokens, cachedInputTokens, cacheWriteInputTokens, outputTokens },
    agent: toThreadAgent(thread),
    model: toTurnModel(thread, harnessModel),
    effort: effortSchema.safeParse(thread.effort).data ?? null,
    skills: skills.map(toThreadSkill),
    status
  };
}
