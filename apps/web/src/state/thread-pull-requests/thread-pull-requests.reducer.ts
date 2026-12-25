import type { ThreadPullRequests } from '@cortex/protocol';

/** The pull requests of the open thread, as they were read last. */
export interface ThreadPullRequestsState extends ThreadPullRequests {
  /** The thread they are of; null while none is open that can have any. */
  readonly threadId: string | null;
}

export type ThreadPullRequestsAction =
  | { readonly type: 'thread_opened'; readonly threadId: string | null }
  | { readonly type: 'loaded'; readonly threadId: string | null; readonly pullRequests: ThreadPullRequests }
  | { readonly type: 'failed'; readonly error: string };

export const noThreadPullRequests: ThreadPullRequestsState = { threadId: null, opened: [], pushes: [], error: null };

export function threadPullRequestsReducer(state: ThreadPullRequestsState, action: ThreadPullRequestsAction): ThreadPullRequestsState {
  switch (action.type) {
    case 'thread_opened':
      return action.threadId === state.threadId ? state : { ...noThreadPullRequests, threadId: action.threadId };
    case 'loaded':
      return action.threadId === state.threadId ? { ...state, ...action.pullRequests } : state;
    case 'failed':
      // What there is stays, as it was last.
      return { ...state, error: action.error };
  }
}
