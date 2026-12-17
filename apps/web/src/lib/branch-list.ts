/** The branches of an environment, read when its picker opens. */
export interface BranchListState {
  readonly status: 'loading' | 'ready' | 'failed';
  readonly branches: readonly string[];
}

export type BranchListAction =
  { readonly type: 'asked' } | { readonly type: 'loaded'; readonly branches: readonly string[] } | { readonly type: 'failed' };

export const emptyBranchList: BranchListState = { status: 'loading', branches: [] };

/** Those of the time before stay while they are read again. */
export function branchListReducer(state: BranchListState, action: BranchListAction): BranchListState {
  switch (action.type) {
    case 'asked':
      return { ...state, status: state.status === 'ready' ? 'ready' : 'loading' };
    case 'loaded':
      return { status: 'ready', branches: action.branches };
    case 'failed':
      return { ...state, status: 'failed' };
  }
}
