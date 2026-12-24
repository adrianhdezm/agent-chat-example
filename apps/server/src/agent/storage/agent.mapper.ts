import { type Agent, effortSchema, isModelOf } from '@cortex/protocol';

import type { AgentModel } from './agent.schema.ts';

/**
 * An agent as the protocol has it. A model that is no longer one of its harness's is the default from then on, and an effort that
 * is none there is, the model's own.
 */
export function toAgent(agent: AgentModel): Agent {
  const { id, name, harness, model, effort, instructions, skillIds, mcpServerIds, isBuiltIn, createdAt, updatedAt } = agent;
  return {
    id,
    name,
    harness,
    model: model !== null && isModelOf(harness, model) ? model : null,
    effort: effortSchema.safeParse(effort).data ?? null,
    instructions,
    skillIds,
    mcpServerIds,
    isBuiltIn,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString()
  };
}
