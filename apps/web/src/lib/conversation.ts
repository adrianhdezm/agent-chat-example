import type { ChatMessage, ServerEvent } from '@agent-chat/shared';

/** The open chat as the screen shows it. It is loading until the server sends its history. */
export interface Conversation {
  readonly chatId: string | null;
  readonly messages: readonly ChatMessage[];
  readonly isLoading: boolean;
  readonly isRunning: boolean;
  /** The message the agent is writing right now; null while it thinks or works. */
  readonly writingId: string | null;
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

export const noConversation: Conversation = {
  chatId: null,
  messages: [],
  isLoading: false,
  isRunning: false,
  writingId: null,
  error: null
};

function appendText(messages: readonly ChatMessage[], messageId: string, delta: string): readonly ChatMessage[] {
  return messages.map((message) =>
    message.id === messageId && message.role === 'assistant' ? { ...message, content: message.content + delta } : message
  );
}

function receive(state: Conversation, event: ServerEvent): Conversation {
  // An event of the chat that was open a moment ago can still arrive; an error without a chat is about this one.
  if (event.type === 'connected' || (event.chatId !== null && event.chatId !== state.chatId)) {
    return state;
  }
  return receiveForOpenChat(state, event);
}

function receiveForOpenChat(state: Conversation, event: Exclude<ServerEvent, { type: 'connected' }>): Conversation {
  switch (event.type) {
    case 'history':
      return { ...state, messages: event.messages, isLoading: false, isRunning: event.isRunning, writingId: null, error: null };
    case 'message':
      return {
        ...state,
        messages: [...state.messages, event.message],
        isRunning: true,
        writingId: event.message.role === 'assistant' ? event.message.id : null,
        error: null
      };
    case 'text_delta':
      return { ...state, messages: appendText(state.messages, event.messageId, event.delta), writingId: event.messageId };
    case 'message_updated':
      return {
        ...state,
        messages: state.messages.map((message) => (message.id === event.message.id ? event.message : message)),
        writingId: event.message.id === state.writingId ? null : state.writingId
      };
    case 'result':
      return { ...state, isRunning: false, writingId: null, error: event.error };
    case 'error':
      return { ...state, isLoading: false, isRunning: false, writingId: null, error: event.message };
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
