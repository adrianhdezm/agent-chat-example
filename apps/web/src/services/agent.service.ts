import { type Agent, type NewAgent, agentSchema } from '@cortex/protocol';

import { api } from '~/services/api-client';

export function fetchAgents(): Promise<Agent[]> {
  return api.get('/agents', agentSchema.array());
}

export function createAgent(input: NewAgent): Promise<Agent> {
  return api.post('/agents', agentSchema, input);
}

export function updateAgent(agentId: string, input: NewAgent): Promise<Agent> {
  return api.patch(`/agents/${agentId}`, agentSchema, input);
}

export function deleteAgent(agentId: string): Promise<void> {
  return api.delete(`/agents/${agentId}`);
}
