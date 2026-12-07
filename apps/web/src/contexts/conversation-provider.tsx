import { type ReactNode, useCallback, useEffect, useMemo, useReducer } from 'react';
import { ReadyState } from 'react-use-websocket';
// The package's default export is CommonJS, which Vite hands to ESM as the whole module object; this named one is the hook.
import { useWebSocket } from 'react-use-websocket/dist/lib/use-websocket';

import { type ClientEvent, type ServerEvent, serverEventSchema } from '@agent-chat/shared';

import { useChats } from '~/contexts/chats-context';
import { ConversationContext } from '~/contexts/conversation-context';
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

/** Holds the open chat, live over the WebSocket, and refreshes the chat list when something may have changed it. */
export function ConversationProvider({ children }: { readonly children: ReactNode }) {
  const { refresh } = useChats();
  const [conversation, dispatch] = useReducer(conversationReducer, noConversation);
  const { chatId } = conversation;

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
    if (isConnected && chatId !== null) {
      sendEvent({ type: 'subscribe', chatId });
    }
  }, [isConnected, chatId, sendEvent]);

  const open = useCallback((next: string | null) => {
    dispatch({ type: 'open', chatId: next });
  }, []);

  const send = useCallback(
    (content: string) => {
      if (chatId !== null && isConnected) {
        dispatch({ type: 'send' });
        sendEvent({ type: 'chat', chatId, content });
      }
    },
    [chatId, isConnected, sendEvent]
  );

  const stop = useCallback(() => {
    if (chatId !== null) {
      sendEvent({ type: 'stop', chatId });
    }
  }, [chatId, sendEvent]);

  const value = useMemo(() => ({ conversation, isConnected, open, send, stop }), [conversation, isConnected, open, send, stop]);

  return <ConversationContext value={value}>{children}</ConversationContext>;
}
