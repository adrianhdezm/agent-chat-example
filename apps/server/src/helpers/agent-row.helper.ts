import type { Agent } from '@agent-chat/protocol';

import type { AgentRow } from '../db/schemas/agent.schema.ts';

export function toAgent({ id, name, harness, model, instructions, isBuiltIn, createdAt, updatedAt }: AgentRow): Agent {
  return { id, name, harness, model, instructions, isBuiltIn, createdAt: createdAt.toISOString(), updatedAt: updatedAt.toISOString() };
}

/** What a thread keeps of the agent it is with, from when it begins. */
export function toThreadAgentColumns({ id, name, harness, model, instructions }: AgentRow) {
  return { agentId: id, agentName: name, harness, model, instructions };
}
