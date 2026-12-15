import { type ReactNode, useCallback, useMemo, useReducer } from 'react';

import { ThreadsContext } from '~/contexts/threads-context';
import * as api from '~/lib/api';
import { emptyThreadList, threadListReducer } from '~/lib/thread-list';

/** Holds the thread list and the requests that change it. */
export function ThreadsProvider({ children }: { readonly children: ReactNode }) {
  const [state, dispatch] = useReducer(threadListReducer, emptyThreadList);

  const fail = useCallback((error: string, cause: unknown) => {
    console.error(error, cause);
    dispatch({ type: 'failed', error });
  }, []);

  const refresh = useCallback(async () => {
    try {
      const threads = await api.fetchThreads();
      dispatch({ type: 'loaded', threads });
    } catch (err) {
      fail('Could not load the threads', err);
    }
  }, [fail]);

  const create = useCallback(async () => {
    try {
      const thread = await api.createThread();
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
        dispatch({ type: 'deleted', threadId });
        return true;
      } catch (err) {
        fail('Could not delete the thread', err);
        return false;
      }
    },
    [fail]
  );

  const value = useMemo(() => ({ ...state, refresh, create, remove }), [state, refresh, create, remove]);

  return <ThreadsContext value={value}>{children}</ThreadsContext>;
}
