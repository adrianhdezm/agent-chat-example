import { useEffect, useEffectEvent } from 'react';

import { usePageInSight } from '~/hooks/use-page-in-sight';
import { useServerConnection } from '~/state/server-connection/server-connection.context';

/**
 * Has the server send what happens in the open thread, and says whether anyone sees it: a page that is out of sight, as a tab behind
 * another, has the thread open and shows nobody that its agent finished.
 */
export function useFollowing(threadId: string | null): void {
  const { isConnected, sendCommand } = useServerConnection();
  const isInSight = usePageInSight();

  const subscribe = useEffectEvent((opened: string) => {
    sendCommand({ type: 'subscribe', commandId: crypto.randomUUID(), threadId: opened, ...(isInSight ? {} : { isLooking: false }) });
  });

  // Also after a reconnect: the `subscribed` it is answered with has what was missed.
  useEffect(() => {
    if (isConnected && threadId !== null) {
      subscribe(threadId);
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
