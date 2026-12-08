import { type ReactNode, useCallback, useEffect, useMemo, useReducer } from 'react';
import { ReadyState } from 'react-use-websocket';
// The package's default export is CommonJS, which Vite hands to ESM as the whole module object; this named one is the hook.
import { useWebSocket } from 'react-use-websocket/dist/lib/use-websocket';

import { type ClientEvent, type ServerEvent, serverEventSchema } from '@agent-chat/shared';

import { useConversations } from '~/contexts/conversations-context';
import { OpenConversationContext } from '~/contexts/open-conversation-context';
import { conversationViewReducer, noConversationView } from '~/lib/conversation-view';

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

/** Holds the open conversation, live over the WebSocket, and refreshes the conversation list when something may have changed it. */
export function OpenConversationProvider({ children }: { readonly children: ReactNode }) {
  const { refresh } = useConversations();
  const [view, dispatch] = useReducer(conversationViewReducer, noConversationView);
  const { conversationId } = view;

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
      // `connected` also comes after every reconnect, and gives the list its first load.
      if (event.type === 'connected' || event.type === 'result' || (event.type === 'message' && event.message.role === 'user')) {
        void refresh();
      }
    }
  });
  const isConnected = readyState === ReadyState.OPEN;

  const sendEvent = useCallback(
    (event: ClientEvent) => {
      // `false`: an event is dropped, not queued, while disconnected; subscribing again on reconnect catches up.
      sendJsonMessage(event, false);
    },
    [sendJsonMessage]
  );

  useEffect(() => {
    if (isConnected && conversationId !== null) {
      sendEvent({ type: 'subscribe', conversationId });
    }
  }, [isConnected, conversationId, sendEvent]);

  const open = useCallback((next: string | null) => {
    dispatch({ type: 'open', conversationId: next });
  }, []);

  const send = useCallback(
    (content: string) => {
      if (conversationId !== null && isConnected) {
        dispatch({ type: 'send' });
        sendEvent({ type: 'send', conversationId, content });
      }
    },
    [conversationId, isConnected, sendEvent]
  );

  const stop = useCallback(() => {
    if (conversationId !== null) {
      sendEvent({ type: 'stop', conversationId });
    }
  }, [conversationId, sendEvent]);

  const value = useMemo(() => ({ view, isConnected, open, send, stop }), [view, isConnected, open, send, stop]);

  return <OpenConversationContext value={value}>{children}</OpenConversationContext>;
}
