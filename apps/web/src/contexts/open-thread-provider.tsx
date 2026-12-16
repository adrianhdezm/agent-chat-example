import { type ReactNode, useCallback, useEffect, useMemo, useReducer } from 'react';

import type { HarnessId, ServerEvent } from '@agent-chat/protocol';

import { OpenThreadContext } from '~/contexts/open-thread-context';
import { useThreadList } from '~/contexts/thread-list-context';
import { useRoutedThread } from '~/hooks/use-routed-thread';
import { useServerSocket } from '~/hooks/use-server-socket';
import { hasMessages, noOpenThread, openThreadReducer } from '~/lib/open-thread';

/**
 * The events after which the thread list is read again. `connected` gives the list its first load, and makes up for what was missed
 * before a reconnect; a rejected command may be about a thread that is gone.
 */
const THREAD_LIST_EVENTS: readonly ServerEvent['type'][] = ['connected', 'threads_changed', 'command_rejected'];

/**
 * Holds the open thread, live over the WebSocket, and refreshes the thread list when something may have changed it. Which thread is
 * open is the URL's to say, so that a refresh, a link, and Back and Forward open it too.
 */
export function OpenThreadProvider({ children }: { readonly children: ReactNode }) {
  const { refresh, loadHarnesses } = useThreadList();
  const [state, dispatch] = useReducer(openThreadReducer, noOpenThread);
  const { threadId, goneThreadId, chosenHarness } = state;
  // Sent until something has been said; the server refuses another one after.
  const harness = chosenHarness !== null && !hasMessages(state) ? chosenHarness : undefined;

  const { isConnected, sendCommand } = useServerSocket((event) => {
    dispatch({ type: 'received', event });
    if (THREAD_LIST_EVENTS.includes(event.type)) {
      void refresh();
    }
    // A server that started again may have other credentials.
    if (event.type === 'connected') {
      void loadHarnesses();
    }
  });

  const { open, close } = useRoutedThread(dispatch, goneThreadId);

  // Also after a reconnect: the `subscribed` it is answered with has what was missed.
  useEffect(() => {
    if (isConnected && threadId !== null) {
      sendCommand({ type: 'subscribe', threadId });
    }
  }, [isConnected, threadId, sendCommand]);

  const send = useCallback(
    (content: string) => {
      if (threadId !== null && isConnected) {
        sendCommand(harness === undefined ? { type: 'send', threadId, content } : { type: 'send', threadId, content, harness });
        dispatch({ type: 'sent' });
      }
    },
    [threadId, isConnected, sendCommand, harness]
  );

  const stop = useCallback(() => {
    if (threadId !== null && isConnected) {
      sendCommand({ type: 'stop', threadId });
      dispatch({ type: 'stop_requested' });
    }
  }, [threadId, isConnected, sendCommand]);

  const chooseHarness = useCallback((next: HarnessId) => {
    dispatch({ type: 'harness_chosen', harness: next });
  }, []);

  const value = useMemo(
    () => ({ ...state, isConnected, open, close, send, stop, chooseHarness }),
    [state, isConnected, open, close, send, stop, chooseHarness]
  );

  return <OpenThreadContext value={value}>{children}</OpenThreadContext>;
}
