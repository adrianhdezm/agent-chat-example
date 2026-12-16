import { type ReactNode, useCallback, useEffect, useMemo, useReducer } from 'react';

import type { ServerEvent } from '@agent-chat/protocol';

import { OpenThreadContext } from '~/contexts/open-thread-context';
import { useThreadList } from '~/contexts/thread-list-context';
import { useServerSocket } from '~/hooks/use-server-socket';
import { noOpenThread, openThreadReducer } from '~/lib/open-thread';

/**
 * `connected` also comes after every reconnect, and gives the list its first load; a first message gives its thread a title, and a
 * thread deleted elsewhere leaves it, which a rejected command may be the first to tell.
 */
function changesThreadList(event: ServerEvent): boolean {
  switch (event.type) {
    case 'message_added':
      return event.message.role === 'user';
    case 'connected':
    case 'turn_ended':
    case 'thread_deleted':
    case 'command_rejected':
      return true;
    default:
      return false;
  }
}

/** Holds the open thread, live over the WebSocket, and refreshes the thread list when something may have changed it. */
export function OpenThreadProvider({ children }: { readonly children: ReactNode }) {
  const { refresh } = useThreadList();
  const [state, dispatch] = useReducer(openThreadReducer, noOpenThread);
  const { threadId } = state;

  const { isConnected, sendCommand } = useServerSocket((event) => {
    dispatch({ type: 'received', event });
    if (changesThreadList(event)) {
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
