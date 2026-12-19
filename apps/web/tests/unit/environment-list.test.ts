import { describe, expect, it } from 'vitest';

import { emptyEnvironmentList, environmentListReducer } from '~/state/environment-list/environment-list.reducer';
import { openEnvironments } from '~/state/environment-list/environment-list.selectors';

const environment = (name: string, isArchived = false) => ({
  id: name,
  name,
  folder: name.toLowerCase(),
  description: '',
  variables: [],
  repositories: [],
  setupScript: '',
  allowedWebsites: [],
  setupStatus: 'ready' as const,
  setupError: '',
  isBuiltIn: name === 'Default',
  isArchived,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z'
});

describe('environment-list', () => {
  it('lists the default environment first, then the rest by name, also one that was saved', () => {
    const loaded = environmentListReducer(emptyEnvironmentList, {
      type: 'loaded',
      environments: [environment('App 10'), environment('App 2'), environment('Default')]
    });
    const saved = environmentListReducer(loaded, { type: 'saved', environment: { ...environment('App 10'), name: 'Aardvark' } });

    expect(loaded.environments.map(({ name }) => name)).toEqual(['Default', 'App 2', 'App 10']);
    expect(saved.environments.map(({ name }) => name)).toEqual(['Default', 'Aardvark', 'App 2']);
  });

  it('keeps the environments when they cannot be loaded again, and says why when they never were', () => {
    const ready = environmentListReducer(emptyEnvironmentList, { type: 'loaded', environments: [environment('Default')] });

    expect(environmentListReducer(ready, { type: 'failed', error: 'No' })).toEqual(ready);
    expect(environmentListReducer(emptyEnvironmentList, { type: 'failed', error: 'No' })).toMatchObject({ status: 'failed', error: 'No' });
  });

  it('leaves the archived ones out for new threads', () => {
    expect(openEnvironments([environment('Default'), environment('Old', true)]).map(({ name }) => name)).toEqual(['Default']);
  });
});
