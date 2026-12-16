import { createContext, useContext } from 'react';

import type { EnvironmentListState } from '~/lib/environment-list';

export interface EnvironmentListContextValue extends EnvironmentListState {
  readonly refresh: () => Promise<void>;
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
