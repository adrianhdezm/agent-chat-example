import { type ReactNode, useCallback, useEffect, useMemo, useReducer } from 'react';
import { ReadyState } from 'react-use-websocket';
// The package's default export is CommonJS, which Vite hands to ESM as the whole module object; this named one is the hook.
import { useWebSocket } from 'react-use-websocket/dist/lib/use-websocket';

import { type ClientCommand, type ServerEvent, serverEventSchema } from '@agent-chat/protocol';

import { OpenThreadContext } from '~/contexts/open-thread-context';
import { useThreadList } from '~/contexts/thread-list-context';
import { noOpenThread, openThreadReducer } from '~/lib/open-thread';

const RECONNECT_MS = 3000;

function socketUrl(): string {
  return `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}/ws`;
}

function readServerEvent(data: unknown): ServerEvent | undefined {
  try {
    return serverEventSchema.parse(JSON.parse(String(data)));
  } catch (err) {
    console.error('Unreadable server event', err);
    return undefined;
  }
}

/** Holds the open thread, live over the WebSocket, and refreshes the thread list when something may have changed it. */
export function OpenThreadProvider({ children }: { readonly children: ReactNode }) {
  const { refresh } = useThreadList();
  const [state, dispatch] = useReducer(openThreadReducer, noOpenThread);
  const { threadId } = state;

  const { sendJsonMessage, readyState } = useWebSocket(socketUrl(), {
    shouldReconnect: () => true,
    reconnectAttempts: Infinity,
    reconnectInterval: RECONNECT_MS,
    // Events are handled here, not through `lastJsonMessage`, which keeps only the last of several that arrive together.
    onMessage: ({ data }) => {
      const event = readServerEvent(data);
      if (!event) {
        return;
      }
      dispatch({ type: 'receive', event });
      // `connected` also comes after every reconnect, and gives the list its first load; a first message gives its thread a title.
      if (event.type === 'connected' || event.type === 'user_message' || event.type === 'turn_ended') {
        void refresh();
      }
    }
  });
  const isConnected = readyState === ReadyState.OPEN;

  const sendCommand = useCallback(
    (command: ClientCommand) => {
      // `false`: a command is dropped, not queued, while disconnected; subscribing again on reconnect catches up.
      sendJsonMessage(command, false);
    },
    [sendJsonMessage]
  );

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
