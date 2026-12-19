import { type ReactNode, useCallback, useMemo, useReducer, useRef } from 'react';

import { showError } from '~/lib/error-toast';
import { createThread, deleteThread, fetchThreads } from '~/services/thread.service';
import { ThreadListActionsContext, ThreadListContext } from '~/state/thread-list/thread-list.context';
import { emptyThreadList, threadListReducer } from '~/state/thread-list/thread-list.reducer';

/** Holds the thread list and the requests that change it. */
export function ThreadListProvider({ children }: { readonly children: ReactNode }) {
  const [state, dispatch] = useReducer(threadListReducer, emptyThreadList);

  const lastRefreshRef = useRef(0);
  const changesRef = useRef(0);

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
        threads = await fetchThreads();
        // A thread created or deleted in the meantime may be missing from the answer, or still be in it.
      } while (isLatest() && changes !== changesRef.current);
      if (isLatest()) {
        dispatch({ type: 'loaded', threads });
      }
    } catch (err) {
      if (isLatest()) {
        console.error('Could not load the threads', err);
        dispatch({ type: 'failed', error: 'Could not load the threads' });
        return false;
      }
    }
    return true;
  }, []);

  const create = useCallback(async () => {
    try {
      const thread = await createThread();
      changesRef.current += 1;
      dispatch({ type: 'created', thread });
      return thread;
    } catch (err) {
      console.error('Could not create a thread', err);
      showError('Could not create a thread');
      return undefined;
    }
  }, []);

  const remove = useCallback(async (threadId: string) => {
    try {
      await deleteThread(threadId);
      changesRef.current += 1;
      dispatch({ type: 'deleted', threadId });
      return true;
    } catch (err) {
      console.error('Could not delete the thread', err);
      showError('Could not delete the thread');
      return false;
    }
  }, []);

  const actions = useMemo(() => ({ refresh, create, remove }), [refresh, create, remove]);

  return (
    <ThreadListContext value={state}>
      <ThreadListActionsContext value={actions}>{children}</ThreadListActionsContext>
    </ThreadListContext>
  );
}
