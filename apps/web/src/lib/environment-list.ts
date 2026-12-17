import type { Environment } from '@cortex/protocol';

import { byName } from '~/lib/by-name';

/** The environments a thread can be in, and why the last request about them failed. */
export interface EnvironmentListState {
  /** Whether the server's environments are in. */
  readonly status: 'loading' | 'ready' | 'failed';
  /** The default one first, then by name. */
  readonly environments: readonly Environment[];
  readonly error: string | null;
}

export type EnvironmentListAction =
  | { readonly type: 'loaded'; readonly environments: readonly Environment[] }
  | { readonly type: 'saved'; readonly environment: Environment }
  | { readonly type: 'failed'; readonly error: string };

export const emptyEnvironmentList: EnvironmentListState = { status: 'loading', environments: [], error: null };

/** A request that fails leaves the environments as they were; the next that succeeds clears the error. */
export function environmentListReducer(state: EnvironmentListState, action: EnvironmentListAction): EnvironmentListState {
  switch (action.type) {
    case 'loaded':
      return { status: 'ready', environments: action.environments.toSorted(byName), error: null };
    case 'saved': {
      const others = state.environments.filter(({ id }) => id !== action.environment.id);
      return { ...state, environments: [...others, action.environment].toSorted(byName), error: null };
    }
    case 'failed':
      return { ...state, status: state.status === 'ready' ? 'ready' : 'failed', error: action.error };
  }
}

/** Those a new thread can be in, if not now, then once they are set up. */
export function openEnvironments(environments: readonly Environment[]): readonly Environment[] {
  return environments.filter(({ isArchived }) => !isArchived);
}
