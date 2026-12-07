import { createContext, useContext } from 'react';

import type { Chat } from '@agent-chat/shared';

import type { ChatListState } from '~/lib/chat-list';

export interface Chats extends ChatListState {
  readonly refresh: () => Promise<void>;
  /** The new chat, or undefined when it could not be created. */
  readonly create: () => Promise<Chat | undefined>;
  /** Whether the chat was deleted. */
  readonly remove: (chatId: string) => Promise<boolean>;
}

export const ChatsContext = createContext<Chats | null>(null);

/** The chat list, from the nearest `ChatsProvider`. */
export function useChats(): Chats {
  const chats = useContext(ChatsContext);
  if (!chats) {
    throw new Error('useChats needs a ChatsProvider above it');
  }
  return chats;
}
