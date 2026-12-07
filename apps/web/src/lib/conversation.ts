import type { ChatMessage, ServerEvent } from '@agent-chat/shared';

/** The open chat as the screen shows it. It is loading until the server sends its history. */
export interface Conversation {
  readonly chatId: string | null;
  readonly messages: readonly ChatMessage[];
  readonly isLoading: boolean;
  readonly isRunning: boolean;
  readonly error: string | null;
}

export type ConversationAction =
  | { readonly type: 'open'; readonly chatId: string | null }
  | { readonly type: 'send' }
  | { readonly type: 'receive'; readonly event: ServerEvent };

/** Whether a tool call is under way; a background command can be, after the agent's turn has ended. */
export function hasRunningTool({ messages }: Pick<Conversation, 'messages'>): boolean {
  return messages.some((message) => message.role === 'tool_use' && message.status === 'running');
}

export const noConversation: Conversation = { chatId: null, messages: [], isLoading: false, isRunning: false, error: null };

function receive(state: Conversation, event: ServerEvent): Conversation {
  // An event of the chat that was open a moment ago can still arrive; an error without a chat is about this one.
  if (event.type === 'connected' || (event.chatId !== null && event.chatId !== state.chatId)) {
    return state;
  }
  switch (event.type) {
    case 'history':
      return { ...state, messages: event.messages, isLoading: false, isRunning: event.isRunning, error: null };
    case 'message':
      return { ...state, messages: [...state.messages, event.message], isRunning: true, error: null };
    case 'message_updated':
      return { ...state, messages: state.messages.map((message) => (message.id === event.message.id ? event.message : message)) };
    case 'result':
      return { ...state, isRunning: false, error: event.error };
    case 'error':
      return { ...state, isLoading: false, isRunning: false, error: event.message };
  }
}

export function conversationReducer(state: Conversation, action: ConversationAction): Conversation {
  switch (action.type) {
    case 'open':
      return { ...noConversation, chatId: action.chatId, isLoading: action.chatId !== null };
    case 'send':
      return { ...state, isRunning: true, error: null };
    case 'receive':
      return receive(state, action.event);
  }
}
