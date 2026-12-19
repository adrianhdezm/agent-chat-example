import type { Environment } from '@cortex/protocol';

/** Those a new thread can be in, if not now, then once they are set up. */
export function openEnvironments(environments: readonly Environment[]): readonly Environment[] {
  return environments.filter(({ isArchived }) => !isArchived);
}
