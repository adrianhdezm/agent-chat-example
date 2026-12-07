import type { Chat } from '@agent-chat/shared';

/** The chats as the sidebar shows them, and why the last request about them failed. */
export interface ChatListState {
  readonly chats: readonly Chat[];
  readonly error: string | null;
}

export type ChatListAction =
  | { readonly type: 'loaded'; readonly chats: readonly Chat[] }
  | { readonly type: 'created'; readonly chat: Chat }
  | { readonly type: 'deleted'; readonly chatId: string }
  | { readonly type: 'failed'; readonly error: string };

export const emptyChatList: ChatListState = { chats: [], error: null };

/** A request that fails leaves the chats as they were; the next that succeeds clears the error. */
export function chatListReducer(state: ChatListState, action: ChatListAction): ChatListState {
  switch (action.type) {
    case 'loaded':
      return { chats: action.chats, error: null };
    case 'created':
      return { chats: [action.chat, ...state.chats], error: null };
    case 'deleted':
      return { chats: state.chats.filter(({ id }) => id !== action.chatId), error: null };
    case 'failed':
      return { ...state, error: action.error };
  }
}
