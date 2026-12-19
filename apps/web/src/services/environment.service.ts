import { type Environment, type EnvironmentChanges, branchesSchema, environmentSchema } from '@cortex/protocol';

import { httpClient } from '~/lib/http-client';

export function fetchEnvironments(): Promise<Environment[]> {
  return httpClient.get('/api/environments', environmentSchema.array());
}

export function createEnvironment(input: EnvironmentChanges): Promise<Environment> {
  return httpClient.post('/api/environments', environmentSchema, input);
}

export function updateEnvironment(environmentId: string, input: EnvironmentChanges): Promise<Environment> {
  return httpClient.patch(`/api/environments/${environmentId}`, environmentSchema, input);
}

/** Tries the setup of an environment again, which goes on after this. */
export function setUpEnvironment(environmentId: string): Promise<Environment> {
  return httpClient.post(`/api/environments/${environmentId}/setup`, environmentSchema);
}

/** The branches a thread in the environment can start on. */
export function fetchBranches(environmentId: string): Promise<string[]> {
  return httpClient.get(`/api/environments/${environmentId}/branches`, branchesSchema);
}
