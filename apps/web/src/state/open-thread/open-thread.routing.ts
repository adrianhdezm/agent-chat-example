import { type Dispatch, useCallback, useEffect } from 'react';
import { useMatch, useNavigate } from 'react-router';

import { THREAD_PATH, pathOfThread, readThreadId } from '~/paths';
import type { OpenThreadAction } from '~/state/open-thread/open-thread.reducer';

interface RoutedThread {
  /** Opens the thread, with the agent picked for it when one is named. */
  readonly open: (threadId: string, agentId?: string) => void;
  /** Closes a deleted thread, if it is the one that is open by now. */
  readonly close: (threadId: string) => void;
}

/**
 * Opens the thread the URL names, and opens and closes threads through the URL, so that a refresh, a link, and Back and Forward open
 * them too. One that is deleted while it is open leaves the URL in place of its entry: Back would only find it gone.
 */
export function useRoutedThread(dispatch: Dispatch<OpenThreadAction>, goneThreadId: string | null): RoutedThread {
  const navigate = useNavigate();
  const match = useMatch(THREAD_PATH);
  const isThreadPage = match !== null;
  const routedThreadId = readThreadId(match?.params.threadId);

  useEffect(() => {
    if (routedThreadId !== null) {
      dispatch({ type: 'opened', threadId: routedThreadId });
    } else {
      dispatch({ type: isThreadPage ? 'not_found' : 'closed' });
    }
  }, [dispatch, isThreadPage, routedThreadId]);

  useEffect(() => {
    if (goneThreadId !== null && goneThreadId === routedThreadId) {
      void navigate('/', { replace: true });
    }
  }, [goneThreadId, routedThreadId, navigate]);

  const open = useCallback(
    (threadId: string, agentId?: string) => {
      if (agentId !== undefined) {
        // Before the URL names it: opening a thread that is open already leaves what is picked for it.
        dispatch({ type: 'opened', threadId });
        dispatch({ type: 'agent_chosen', agentId });
      }
      // Once more would put it in the history twice.
      if (threadId !== routedThreadId) {
        void navigate(pathOfThread(threadId));
      }
    },
    [dispatch, navigate, routedThreadId]
  );

  const close = useCallback(
    (threadId: string) => {
      dispatch({ type: 'deleted', threadId });
    },
    [dispatch]
  );

  return { open, close };
}
