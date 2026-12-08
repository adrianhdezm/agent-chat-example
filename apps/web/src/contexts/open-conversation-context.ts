import { createContext, useContext } from 'react';

import type { ConversationView } from '~/lib/conversation-view';

export interface OpenConversation {
  readonly view: ConversationView;
  readonly isConnected: boolean;
  readonly open: (conversationId: string | null) => void;
  readonly send: (content: string) => void;
  /** Stops the agent's turn and its background commands. */
  readonly stop: () => void;
}

export const OpenConversationContext = createContext<OpenConversation | null>(null);

/** The open conversation, from the nearest `OpenConversationProvider`. */
export function useOpenConversation(): OpenConversation {
  const view = useContext(OpenConversationContext);
  if (!view) {
    throw new Error('useOpenConversation needs a OpenConversationProvider above it');
  }
  return view;
}
