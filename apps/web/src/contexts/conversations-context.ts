import { createContext, useContext } from 'react';

import type { Conversation } from '@agent-chat/shared';

import type { ConversationListState } from '~/lib/conversation-list';

export interface Conversations extends ConversationListState {
  readonly refresh: () => Promise<void>;
  /** The new conversation, or undefined when it could not be created. */
  readonly create: () => Promise<Conversation | undefined>;
  /** Whether the conversation was deleted. */
  readonly remove: (conversationId: string) => Promise<boolean>;
}

export const ConversationsContext = createContext<Conversations | null>(null);

/** The conversation list, from the nearest `ConversationsProvider`. */
export function useConversations(): Conversations {
  const conversations = useContext(ConversationsContext);
  if (!conversations) {
    throw new Error('useConversations needs a ConversationsProvider above it');
  }
  return conversations;
}
