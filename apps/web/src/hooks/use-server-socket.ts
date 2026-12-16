import { useCallback } from 'react';
import { ReadyState } from 'react-use-websocket';
// The package's default export is CommonJS, which Vite hands to ESM as the whole module object; this named one is the hook.
import { useWebSocket } from 'react-use-websocket/dist/lib/use-websocket';

import { type ClientCommand, type ServerEvent, serverEventSchema } from '@agent-chat/protocol';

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

interface ServerSocket {
  readonly isConnected: boolean;
  /** Dropped, not queued, while disconnected: what the server missed is for the caller to catch up on once it is back. */
  readonly sendCommand: (command: ClientCommand) => void;
}

/** A WebSocket to the server, opened again whenever it is lost. `onEvent` gets every event that can be read. */
export function useServerSocket(onEvent: (event: ServerEvent) => void): ServerSocket {
  const { sendJsonMessage, readyState } = useWebSocket(socketUrl(), {
    shouldReconnect: () => true,
    reconnectAttempts: Infinity,
    reconnectInterval: RECONNECT_MS,
    // Events are handled here, not through `lastJsonMessage`, which keeps only the last of several that arrive together.
    onMessage: ({ data }) => {
      const event = readServerEvent(data);
      if (event) {
        onEvent(event);
      }
    }
  });

  const sendCommand = useCallback(
    (command: ClientCommand) => {
      sendJsonMessage(command, false);
    },
    [sendJsonMessage]
  );

  return { isConnected: readyState === ReadyState.OPEN, sendCommand };
}
