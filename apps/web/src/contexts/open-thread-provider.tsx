import { type ReactNode, useCallback, useEffect, useMemo, useReducer } from 'react';

import { OpenThreadContext } from '~/contexts/open-thread-context';
import { useThreadList } from '~/contexts/thread-list-context';
import { useServerSocket } from '~/hooks/use-server-socket';
import { noOpenThread, openThreadReducer } from '~/lib/open-thread';

/** Holds the open thread, live over the WebSocket, and refreshes the thread list when something may have changed it. */
export function OpenThreadProvider({ children }: { readonly children: ReactNode }) {
  const { refresh } = useThreadList();
  const [state, dispatch] = useReducer(openThreadReducer, noOpenThread);
  const { threadId } = state;

  const { isConnected, sendCommand } = useServerSocket((event) => {
    dispatch({ type: 'receive', event });
    // `connected` also comes after every reconnect, and gives the list its first load; a first message gives its thread a title.
    if (event.type === 'connected' || event.type === 'user_message' || event.type === 'turn_ended') {
      void refresh();
    }
  });

  // Also after a reconnect: the `history` it is answered with has what was missed.
  useEffect(() => {
    if (isConnected && threadId !== null) {
      sendCommand({ type: 'subscribe', threadId });
    }
  }, [isConnected, threadId, sendCommand]);

  const open = useCallback((next: string) => {
    dispatch({ type: 'open', threadId: next });
  }, []);

  const closeDeleted = useCallback((deleted: string) => {
    dispatch({ type: 'deleted', threadId: deleted });
  }, []);

  const send = useCallback(
    (content: string) => {
      if (threadId !== null && isConnected) {
        sendCommand({ type: 'send', threadId, content });
        dispatch({ type: 'sent' });
      }
    },
    [threadId, isConnected, sendCommand]
  );

  const stop = useCallback(() => {
    if (threadId !== null && isConnected) {
      sendCommand({ type: 'stop', threadId });
      dispatch({ type: 'stopRequested' });
    }
  }, [threadId, isConnected, sendCommand]);

  const value = useMemo(
    () => ({ ...state, isConnected, open, closeDeleted, send, stop }),
    [state, isConnected, open, closeDeleted, send, stop]
  );

  return <OpenThreadContext value={value}>{children}</OpenThreadContext>;
}
