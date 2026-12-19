import { type Agent, type NewAgent, agentSchema } from '@cortex/protocol';

import { httpClient } from '~/lib/http-client';

export function fetchAgents(): Promise<Agent[]> {
  return httpClient.get('/api/agents', agentSchema.array());
}

export function createAgent(input: NewAgent): Promise<Agent> {
  return httpClient.post('/api/agents', agentSchema, input);
}

export function updateAgent(agentId: string, input: NewAgent): Promise<Agent> {
  return httpClient.patch(`/api/agents/${agentId}`, agentSchema, input);
}

export function deleteAgent(agentId: string): Promise<void> {
  return httpClient.delete(`/api/agents/${agentId}`);
}
