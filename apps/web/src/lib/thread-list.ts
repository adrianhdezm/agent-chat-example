import type { Harnesses, Thread } from '@agent-chat/protocol';

/** The threads as the sidebar shows them, and why the last request about them failed. */
export interface ThreadListState {
  /** Whether the server's threads are in: an empty list says nothing before. */
  readonly status: 'loading' | 'ready' | 'failed';
  readonly threads: readonly Thread[];
  /** What the server can run a thread on; null until it says. */
  readonly harnesses: Harnesses | null;
  readonly error: string | null;
}

export type ThreadListAction =
  | { readonly type: 'loaded'; readonly threads: readonly Thread[] }
  | { readonly type: 'harnesses_loaded'; readonly harnesses: Harnesses }
  | { readonly type: 'created'; readonly thread: Thread }
  | { readonly type: 'deleted'; readonly threadId: string }
  | { readonly type: 'failed'; readonly error: string };

export const emptyThreadList: ThreadListState = { status: 'loading', threads: [], harnesses: null, error: null };

/** A request that fails leaves the threads as they were; the next that succeeds clears the error. */
export function threadListReducer(state: ThreadListState, action: ThreadListAction): ThreadListState {
  switch (action.type) {
    case 'loaded':
      return { ...state, status: 'ready', threads: action.threads, error: null };
    case 'harnesses_loaded':
      return { ...state, harnesses: action.harnesses };
    case 'created':
      // The list can have been loaded with it before the answer to its own request came.
      return { ...state, threads: [action.thread, ...state.threads.filter(({ id }) => id !== action.thread.id)], error: null };
    case 'deleted':
      return { ...state, threads: state.threads.filter(({ id }) => id !== action.threadId), error: null };
    case 'failed':
      return { ...state, status: state.status === 'ready' ? 'ready' : 'failed', error: action.error };
  }
}

/** The threads whose title has the text in it, in any case; all of them without a text. */
export function searchThreads(threads: readonly Thread[], query: string): readonly Thread[] {
  const text = query.trim().toLowerCase();
  return text === '' ? threads : threads.filter(({ title }) => title.toLowerCase().includes(text));
}
