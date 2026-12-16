import type { Environment } from '@cortex/protocol';

/** The environments a thread can be in. */
export interface EnvironmentListState {
  /** The default one first, then by name; empty until the server's are in. */
  readonly environments: readonly Environment[];
}

export interface EnvironmentListAction {
  readonly type: 'loaded';
  readonly environments: readonly Environment[];
}

export const emptyEnvironmentList: EnvironmentListState = { environments: [] };

/** A request that fails leaves the environments as they were. */
export function environmentListReducer(_state: EnvironmentListState, action: EnvironmentListAction): EnvironmentListState {
  return { environments: action.environments };
}
