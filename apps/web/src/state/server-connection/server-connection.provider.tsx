import { type ReactNode, useCallback, useMemo, useRef } from 'react';

import type { ServerEvent } from '@cortex/protocol';

import { useServerSocket } from '~/hooks/use-server-socket';
import { ServerConnectionContext, type ServerEventListener } from '~/state/server-connection/server-connection.context';

/**
 * Holds the WebSocket to the server, open again whenever it is lost, and hands each event to the slices that listen. Each slice says
 * which events matter to it, and what to ask for after a reconnect.
 */
export function ServerConnectionProvider({ children }: { readonly children: ReactNode }) {
  const listenersRef = useRef(new Set<ServerEventListener>());

  const { isConnected, sendCommand } = useServerSocket((event: ServerEvent) => {
    for (const listener of listenersRef.current) {
      listener(event);
    }
  });

  const listen = useCallback((listener: ServerEventListener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  const value = useMemo(() => ({ isConnected, sendCommand, listen }), [isConnected, sendCommand, listen]);
  return <ServerConnectionContext value={value}>{children}</ServerConnectionContext>;
}
