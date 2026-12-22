import type { Agent } from '@cortex/protocol';

import type { AgentModel } from './agent.schema.ts';

export function toAgent({ id, name, harness, model, instructions, isBuiltIn, createdAt, updatedAt }: AgentModel): Agent {
  return { id, name, harness, model, instructions, isBuiltIn, createdAt: createdAt.toISOString(), updatedAt: updatedAt.toISOString() };
}
