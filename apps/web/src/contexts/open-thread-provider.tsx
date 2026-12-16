import { type ReactNode, useCallback, useEffect, useMemo, useReducer } from 'react';

import type { ServerEvent } from '@agent-chat/protocol';

import { OpenThreadContext } from '~/contexts/open-thread-context';
import { useThreadList } from '~/contexts/thread-list-context';
import { useServerSocket } from '~/hooks/use-server-socket';
import { noOpenThread, openThreadReducer } from '~/lib/open-thread';

/**
 * The events after which the thread list is read again. `connected` gives the list its first load, and makes up for what was missed
 * before a reconnect; a rejected command may be about a thread that is gone.
 */
const THREAD_LIST_EVENTS: readonly ServerEvent['type'][] = ['connected', 'threads_changed', 'command_rejected'];

/** Holds the open thread, live over the WebSocket, and refreshes the thread list when something may have changed it. */
export function OpenThreadProvider({ children }: { readonly children: ReactNode }) {
  const { refresh } = useThreadList();
  const [state, dispatch] = useReducer(openThreadReducer, noOpenThread);
  const { threadId } = state;

  const { isConnected, sendCommand } = useServerSocket((event) => {
    dispatch({ type: 'received', event });
    if (THREAD_LIST_EVENTS.includes(event.type)) {
      void refresh();
    }
  });

  // Also after a reconnect: the `subscribed` it is answered with has what was missed.
  useEffect(() => {
    if (isConnected && threadId !== null) {
      sendCommand({ type: 'subscribe', threadId });
    }
  }, [isConnected, threadId, sendCommand]);

  const open = useCallback((next: string) => {
    dispatch({ type: 'opened', threadId: next });
  }, []);

  const close = useCallback((closed: string) => {
    dispatch({ type: 'closed', threadId: closed });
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
      dispatch({ type: 'stop_requested' });
    }
  }, [threadId, isConnected, sendCommand]);

  const value = useMemo(() => ({ ...state, isConnected, open, close, send, stop }), [state, isConnected, open, close, send, stop]);

  return <OpenThreadContext value={value}>{children}</OpenThreadContext>;
}
