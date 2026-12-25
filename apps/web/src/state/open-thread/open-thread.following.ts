import { useEffect, useEffectEvent, useRef } from 'react';

import { usePageInSight } from '~/hooks/use-page-in-sight';
import type { OpenThreadState } from '~/state/open-thread/open-thread.reducer';
import { useServerConnection } from '~/state/server-connection/server-connection.context';

/**
 * Has the server send what happens in the open thread, and says whether anyone sees it: a page that is out of sight, as a tab behind
 * another, has the thread open and shows nobody that its agent finished. So does one that went on to a page without a thread: the server
 * keeps sending it what happens in the last one.
 */
export function useFollowing({ threadId, goneThreadId }: Pick<OpenThreadState, 'threadId' | 'goneThreadId'>): void {
  const { isConnected, sendCommand } = useServerConnection();
  const isInSight = usePageInSight();

  /** The thread the server sends it, until it is asked for another. */
  const followedRef = useRef<string | null>(null);

  const follow = useEffectEvent(() => {
    const followed = followedRef.current;
    followedRef.current = threadId;
    const commandId = crypto.randomUUID();
    if (threadId !== null) {
      sendCommand({ type: 'subscribe', commandId, threadId, ...(isInSight ? {} : { isLooking: false }) });
    } else if (followed !== null && followed !== goneThreadId) {
      sendCommand({ type: 'look', commandId, threadId: followed, isLooking: false });
    }
  });

  // Also after a reconnect: the `subscribed` it is answered with has what was missed.
  useEffect(() => {
    if (isConnected) {
      follow();
    } else {
      followedRef.current = null;
    }
  }, [isConnected, threadId]);

  const look = useEffectEvent((isLooking: boolean) => {
    if (isConnected && threadId !== null) {
      sendCommand({ type: 'look', commandId: crypto.randomUUID(), threadId, isLooking });
    }
  });

  // Not as a thread is opened, which says so itself.
  useEffect(() => {
    look(isInSight);
  }, [isInSight]);
}
