import { useReducer } from 'react';

import { fetchBranches } from '~/services/environment.service';

interface BranchListState {
  readonly status: 'loading' | 'ready' | 'failed';
  readonly branches: readonly string[];
}

type BranchListAction =
  { readonly type: 'asked' } | { readonly type: 'loaded'; readonly branches: readonly string[] } | { readonly type: 'failed' };

const emptyBranchList: BranchListState = { status: 'loading', branches: [] };

/** Those of the time before stay while they are read again. */
function branchListReducer(state: BranchListState, action: BranchListAction): BranchListState {
  switch (action.type) {
    case 'asked':
      return { ...state, status: state.status === 'ready' ? 'ready' : 'loading' };
    case 'loaded':
      return { status: 'ready', branches: action.branches };
    case 'failed':
      return { ...state, status: 'failed' };
  }
}

interface BranchList extends BranchListState {
  /** Reads them, again if they were before. */
  readonly load: () => Promise<void>;
}

/** The branches a thread in an environment can start on, once they are asked for. */
export function useBranchList(environmentId: string): BranchList {
  const [state, dispatch] = useReducer(branchListReducer, emptyBranchList);

  const load = async (): Promise<void> => {
    dispatch({ type: 'asked' });
    try {
      const branches = await fetchBranches(environmentId);
      dispatch({ type: 'loaded', branches });
    } catch (err) {
      console.error('Could not load the branches', err);
      dispatch({ type: 'failed' });
    }
  };

  return { ...state, load };
}
