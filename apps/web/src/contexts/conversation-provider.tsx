import { type ReactNode, useCallback, useEffect, useMemo, useReducer } from 'react';
import { ReadyState } from 'react-use-websocket';
// The package's default export is CommonJS, which Vite hands to ESM as the whole module object; this named one is the hook.
import { useWebSocket } from 'react-use-websocket/dist/lib/use-websocket';

import { type ClientEvent, type ServerEvent, serverEventSchema } from '@agent-chat/shared';

import { ConversationContext } from '~/contexts/conversation-context';
import { useThreads } from '~/contexts/threads-context';
import { conversationReducer, noConversation } from '~/lib/conversation';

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
export function ConversationProvider({ children }: { readonly children: ReactNode }) {
  const { refresh } = useThreads();
  const [conversation, dispatch] = useReducer(conversationReducer, noConversation);
  const { threadId } = conversation;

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
    if (isConnected && threadId !== null) {
      sendEvent({ type: 'subscribe', threadId });
    }
  }, [isConnected, threadId, sendEvent]);

  const open = useCallback((next: string | null) => {
    dispatch({ type: 'open', threadId: next });
  }, []);

  const send = useCallback(
    (content: string) => {
      if (threadId !== null && isConnected) {
        dispatch({ type: 'send' });
        sendEvent({ type: 'send', threadId, content });
      }
    },
    [threadId, isConnected, sendEvent]
  );

  const stop = useCallback(() => {
    if (threadId !== null) {
      sendEvent({ type: 'stop', threadId });
    }
  }, [threadId, sendEvent]);

  const value = useMemo(() => ({ conversation, isConnected, open, send, stop }), [conversation, isConnected, open, send, stop]);

  return <ConversationContext value={value}>{children}</ConversationContext>;
}
