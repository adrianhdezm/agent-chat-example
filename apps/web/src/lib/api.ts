import {
  type Agent,
  type Environment,
  type EnvironmentChanges,
  type Harnesses,
  type NewAgent,
  type Thread,
  agentSchema,
  environmentSchema,
  harnessesSchema,
  threadSchema
} from '@cortex/protocol';

import { ApiError } from '~/lib/api-error';

/** Why the server refused, from its error body, which a proxy in between does not write. */
async function messageOf(response: Response): Promise<string | undefined> {
  try {
    const body: unknown = await response.json();
    return typeof body === 'object' && body !== null && 'message' in body && typeof body.message === 'string' ? body.message : undefined;
  } catch {
    return undefined;
  }
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`/api${path}`, init);
  if (!response.ok) {
    const message = await messageOf(response);
    throw new ApiError(response.status, message ?? `${init?.method ?? 'GET'} /api${path} answered ${String(response.status)}`);
  }
  return response;
}

export async function fetchThreads(): Promise<Thread[]> {
  const response = await request('/threads');
  const body: unknown = await response.json();
  return threadSchema.array().parse(body);
}

export async function fetchHarnesses(): Promise<Harnesses> {
  const response = await request('/harnesses');
  const body: unknown = await response.json();
  return harnessesSchema.parse(body);
}

export async function fetchAgents(): Promise<Agent[]> {
  const response = await request('/agents');
  const body: unknown = await response.json();
  return agentSchema.array().parse(body);
}

export async function fetchEnvironments(): Promise<Environment[]> {
  const response = await request('/environments');
  const body: unknown = await response.json();
  return environmentSchema.array().parse(body);
}

/** Creates an environment, or changes the one with the id. */
export async function saveEnvironment(input: EnvironmentChanges, environmentId?: string): Promise<Environment> {
  const response = await request(environmentId === undefined ? '/environments' : `/environments/${environmentId}`, {
    method: environmentId === undefined ? 'POST' : 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input)
  });
  const body: unknown = await response.json();
  return environmentSchema.parse(body);
}

/** Creates an agent, or changes the one with the id. */
export async function saveAgent(input: NewAgent, agentId?: string): Promise<Agent> {
  const response = await request(agentId === undefined ? '/agents' : `/agents/${agentId}`, {
    method: agentId === undefined ? 'POST' : 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input)
  });
  const body: unknown = await response.json();
  return agentSchema.parse(body);
}

export async function deleteAgent(agentId: string): Promise<void> {
  await request(`/agents/${agentId}`, { method: 'DELETE' });
}

export async function createThread(): Promise<Thread> {
  const response = await request('/threads', { method: 'POST' });
  const body: unknown = await response.json();
  return threadSchema.parse(body);
}

export async function deleteThread(threadId: string): Promise<void> {
  await request(`/threads/${threadId}`, { method: 'DELETE' });
}
