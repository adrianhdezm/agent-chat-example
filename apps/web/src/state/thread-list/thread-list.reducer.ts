import type { Thread } from '@cortex/protocol';

/** The threads as the sidebar shows them. */
export interface ThreadListState {
  /** Whether the server's threads are in: an empty list says nothing before. */
  readonly status: 'loading' | 'ready' | 'failed';
  readonly threads: readonly Thread[];
  /** Why they could not be loaded, when the status is `failed`. */
  readonly error: string | null;
}

export type ThreadListAction =
  | { readonly type: 'loaded'; readonly threads: readonly Thread[] }
  | { readonly type: 'created'; readonly thread: Thread }
  | { readonly type: 'renamed'; readonly threadId: string; readonly title: string }
  | { readonly type: 'deleted'; readonly threadId: string }
  | { readonly type: 'failed'; readonly error: string };

export const emptyThreadList: ThreadListState = { status: 'loading', threads: [], error: null };

/** Once the threads are in, they stay as they are when they cannot be read again. */
export function threadListReducer(state: ThreadListState, action: ThreadListAction): ThreadListState {
  switch (action.type) {
    case 'loaded':
      return { ...state, status: 'ready', threads: action.threads, error: null };
    case 'created':
      // The list can have been loaded with it before the answer to its own request came.
      return { ...state, threads: [action.thread, ...state.threads.filter(({ id }) => id !== action.thread.id)] };
    case 'renamed':
      // Only its title: the rest of it may be newer here than in the answer to the request.
      return {
        ...state,
        threads: state.threads.map((thread) => (thread.id === action.threadId ? { ...thread, title: action.title } : thread))
      };
    case 'deleted':
      return { ...state, threads: state.threads.filter(({ id }) => id !== action.threadId) };
    case 'failed':
      return state.status === 'ready' ? state : { ...state, status: 'failed', error: action.error };
  }
}
