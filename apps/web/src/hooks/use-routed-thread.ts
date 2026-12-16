import { type Dispatch, useCallback, useEffect } from 'react';

import { useThreadRoute } from '~/hooks/use-thread-route';
import type { OpenThreadAction } from '~/lib/open-thread';

interface RoutedThread {
  readonly open: (threadId: string) => void;
  /** Closes the thread if it is the one that is open by now. */
  readonly close: (threadId: string) => void;
}

/**
 * Opens the thread the URL names, and opens and closes threads through the URL, so that a refresh, a link, and Back and Forward open
 * them too. A thread the server said is gone leaves the URL in place of its entry: Back would only find it gone again.
 */
export function useRoutedThread(dispatch: Dispatch<OpenThreadAction>, goneThreadId: string | null): RoutedThread {
  const { routedThreadId, navigate } = useThreadRoute();

  useEffect(() => {
    dispatch(routedThreadId === null ? { type: 'closed' } : { type: 'opened', threadId: routedThreadId });
  }, [dispatch, routedThreadId]);

  useEffect(() => {
    if (goneThreadId !== null && goneThreadId === routedThreadId) {
      navigate(null, { replace: true });
    }
  }, [goneThreadId, routedThreadId, navigate]);

  const open = useCallback(
    (next: string) => {
      navigate(next);
    },
    [navigate]
  );

  const close = useCallback(
    (closed: string) => {
      if (closed === routedThreadId) {
        navigate(null, { replace: true });
      }
    },
    [routedThreadId, navigate]
  );

  return { open, close };
}
