import type { Conversation } from '@agent-chat/shared';

/** The conversations as the sidebar shows them, and why the last request about them failed. */
export interface ConversationListState {
  readonly conversations: readonly Conversation[];
  readonly error: string | null;
}

export type ConversationListAction =
  | { readonly type: 'loaded'; readonly conversations: readonly Conversation[] }
  | { readonly type: 'created'; readonly conversation: Conversation }
  | { readonly type: 'deleted'; readonly conversationId: string }
  | { readonly type: 'failed'; readonly error: string };

export const emptyConversationList: ConversationListState = { conversations: [], error: null };

/** A request that fails leaves the conversations as they were; the next that succeeds clears the error. */
export function conversationListReducer(state: ConversationListState, action: ConversationListAction): ConversationListState {
  switch (action.type) {
    case 'loaded':
      return { conversations: action.conversations, error: null };
    case 'created':
      return { conversations: [action.conversation, ...state.conversations], error: null };
    case 'deleted':
      return { conversations: state.conversations.filter(({ id }) => id !== action.conversationId), error: null };
    case 'failed':
      return { ...state, error: action.error };
  }
}
