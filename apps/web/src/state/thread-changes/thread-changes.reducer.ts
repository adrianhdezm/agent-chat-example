import type { RepositoryDiff } from '@cortex/protocol';

/** What the open thread changed in its repositories, as it was read last, and whether that is shown. */
export interface ThreadChangesState {
  /** The thread it is of; null while none is open that can have any. */
  readonly threadId: string | null;
  readonly status: 'loading' | 'ready' | 'failed';
  /** Once they are in, they stay while they are read again, and when that fails. */
  readonly diffs: readonly RepositoryDiff[];
  readonly isShown: boolean;
}

export type ThreadChangesAction =
  | { readonly type: 'thread_opened'; readonly threadId: string | null }
  | { readonly type: 'loaded'; readonly threadId: string; readonly diffs: readonly RepositoryDiff[] }
  | { readonly type: 'failed'; readonly threadId: string }
  | { readonly type: 'shown'; readonly isShown: boolean };

export const noThreadChanges: ThreadChangesState = { threadId: null, status: 'loading', diffs: [], isShown: false };

export function threadChangesReducer(state: ThreadChangesState, action: ThreadChangesAction): ThreadChangesState {
  switch (action.type) {
    case 'thread_opened':
      return action.threadId === state.threadId ? state : { ...noThreadChanges, threadId: action.threadId };
    case 'loaded':
      return action.threadId === state.threadId ? { ...state, status: 'ready', diffs: action.diffs } : state;
    case 'failed':
      return action.threadId === state.threadId ? { ...state, status: 'failed' } : state;
    case 'shown':
      return { ...state, isShown: action.isShown };
  }
}
