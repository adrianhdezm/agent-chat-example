import { createContext, useContext } from 'react';

import type { Conversation } from '~/lib/conversation';

export interface OpenConversation {
  readonly conversation: Conversation;
  readonly isConnected: boolean;
  readonly open: (threadId: string | null) => void;
  readonly send: (content: string) => void;
  /** Stops the agent's turn and its background commands. */
  readonly stop: () => void;
}

export const ConversationContext = createContext<OpenConversation | null>(null);

/** The open thread, from the nearest `ConversationProvider`. */
export function useConversation(): OpenConversation {
  const conversation = useContext(ConversationContext);
  if (!conversation) {
    throw new Error('useConversation needs a ConversationProvider above it');
  }
  return conversation;
}
