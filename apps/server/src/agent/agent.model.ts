import type { z } from 'zod';

import type { Agent } from '@cortex/protocol';

import type { createAgentInputSchema, selectAgentSchema, updateAgentInputSchema } from './agent.schema.ts';

/** An agent, as it is saved. */
export type AgentModel = z.infer<typeof selectAgentSchema>;
export type CreateAgentInput = z.infer<typeof createAgentInputSchema>;
export type UpdateAgentInput = z.infer<typeof updateAgentInputSchema>;

export function toAgent({ id, name, harness, model, instructions, isBuiltIn, createdAt, updatedAt }: AgentModel): Agent {
  return { id, name, harness, model, instructions, isBuiltIn, createdAt: createdAt.toISOString(), updatedAt: updatedAt.toISOString() };
}
