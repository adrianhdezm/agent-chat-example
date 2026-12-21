import { useEffect, useRef } from 'react';

import type { ClientCommand, ServerEvent } from '@cortex/protocol';

import { createStateContext } from '~/state/create-state-context';

export type ServerEventListener = (event: ServerEvent) => void;

/** The WebSocket to the server, which every slice that hears from it shares. */
export interface ServerConnection {
  readonly isConnected: boolean;
  /** Dropped, not queued, while disconnected: what the server missed is for the caller to catch up on once it is back. */
  readonly sendCommand: (command: ClientCommand) => void;
  /** Calls the listener with every event the server sends, until the function it gives back is called. */
  readonly listen: (listener: ServerEventListener) => () => void;
}

/** The connection, from the nearest `ServerConnectionProvider`. */
export const [ServerConnectionContext, useServerConnection] = createStateContext<ServerConnection>(
  'useServerConnection',
  'ServerConnectionProvider'
);

/** Calls `onEvent` with every event the server sends: the one of the last render, so it reads the state as it is now. */
export function useServerEvent(onEvent: ServerEventListener): void {
  const { listen } = useServerConnection();
  const onEventRef = useRef(onEvent);
  useEffect(() => {
    onEventRef.current = onEvent;
  });
  useEffect(
    () =>
      listen((event) => {
        onEventRef.current(event);
      }),
    [listen]
  );
}
