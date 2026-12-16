import { type ReactNode, useCallback, useMemo, useReducer, useRef } from 'react';

import { ThreadListContext } from '~/contexts/thread-list-context';
import * as api from '~/lib/api';
import { emptyThreadList, threadListReducer } from '~/lib/thread-list';

/** Holds the thread list and the requests that change it. */
export function ThreadListProvider({ children }: { readonly children: ReactNode }) {
  const [state, dispatch] = useReducer(threadListReducer, emptyThreadList);

  const lastRefreshRef = useRef(0);
  const changesRef = useRef(0);

  const fail = useCallback((error: string, cause: unknown) => {
    console.error(error, cause);
    dispatch({ type: 'failed', error });
  }, []);

  const refresh = useCallback(async () => {
    lastRefreshRef.current += 1;
    const refreshId = lastRefreshRef.current;
    // Answers can come out of order, and only the latest request's counts.
    const isLatest = (): boolean => refreshId === lastRefreshRef.current;
    try {
      let threads;
      let changes;
      do {
        changes = changesRef.current;
        threads = await api.fetchThreads();
        // A thread created or deleted in the meantime may be missing from the answer, or still be in it.
      } while (isLatest() && changes !== changesRef.current);
      if (isLatest()) {
        dispatch({ type: 'loaded', threads });
      }
    } catch (err) {
      if (isLatest()) {
        fail('Could not load the threads', err);
      }
    }
  }, [fail]);

  const loadHarnesses = useCallback(async () => {
    try {
      const harnesses = await api.fetchHarnesses();
      dispatch({ type: 'harnesses_loaded', harnesses });
    } catch (err) {
      fail('Could not load the agents', err);
    }
  }, [fail]);

  const create = useCallback(async () => {
    try {
      const thread = await api.createThread();
      changesRef.current += 1;
      dispatch({ type: 'created', thread });
      return thread;
    } catch (err) {
      fail('Could not create a thread', err);
      return undefined;
    }
  }, [fail]);

  const remove = useCallback(
    async (threadId: string) => {
      try {
        await api.deleteThread(threadId);
        changesRef.current += 1;
        dispatch({ type: 'deleted', threadId });
        return true;
      } catch (err) {
        fail('Could not delete the thread', err);
        return false;
      }
    },
    [fail]
  );

  const value = useMemo(() => ({ ...state, refresh, loadHarnesses, create, remove }), [state, refresh, loadHarnesses, create, remove]);

  return <ThreadListContext value={value}>{children}</ThreadListContext>;
}
