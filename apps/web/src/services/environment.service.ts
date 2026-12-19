import { type Environment, type EnvironmentChanges, branchesSchema, environmentSchema } from '@cortex/protocol';

import { api } from '~/services/api-client';

export function fetchEnvironments(): Promise<Environment[]> {
  return api.get('/environments', environmentSchema.array());
}

export function createEnvironment(input: EnvironmentChanges): Promise<Environment> {
  return api.post('/environments', environmentSchema, input);
}

export function updateEnvironment(environmentId: string, input: EnvironmentChanges): Promise<Environment> {
  return api.patch(`/environments/${environmentId}`, environmentSchema, input);
}

/** Tries the setup of an environment again, which goes on after this. */
export function setUpEnvironment(environmentId: string): Promise<Environment> {
  return api.post(`/environments/${environmentId}/setup`, environmentSchema);
}

/** The branches a thread in the environment can start on. */
export function fetchBranches(environmentId: string): Promise<string[]> {
  return api.get(`/environments/${environmentId}/branches`, branchesSchema);
}
