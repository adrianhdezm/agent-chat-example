import { type Agent, isModelOf } from '@cortex/protocol';

import type { AgentModel } from './agent.schema.ts';

/** An agent as the protocol has it. A model that is no longer one of its harness's is the default from then on. */
export function toAgent({ id, name, harness, model, instructions, isBuiltIn, createdAt, updatedAt }: AgentModel): Agent {
  return {
    id,
    name,
    harness,
    model: model !== null && isModelOf(harness, model) ? model : null,
    instructions,
    isBuiltIn,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString()
  };
}
