import { createContext, useContext } from 'react';

import type { Environment, EnvironmentChanges } from '@cortex/protocol';

import type { EnvironmentListState } from '~/lib/environment-list';

export interface EnvironmentListContextValue extends EnvironmentListState {
  /** Reads the environments. False when it could not. */
  readonly refresh: () => Promise<boolean>;
  /** Creates an environment, or changes the one with the id. Says why when it could not. */
  readonly save: (input: EnvironmentChanges, environmentId?: string) => Promise<Environment | string>;
  /** Tries the setup of an environment again. */
  readonly setUp: (environmentId: string) => Promise<void>;
}

export const EnvironmentListContext = createContext<EnvironmentListContextValue | null>(null);

/** The environments, from the nearest `EnvironmentListProvider`. */
export function useEnvironmentList(): EnvironmentListContextValue {
  const environmentList = useContext(EnvironmentListContext);
  if (!environmentList) {
    throw new Error('useEnvironmentList needs an EnvironmentListProvider above it');
  }
  return environmentList;
}
