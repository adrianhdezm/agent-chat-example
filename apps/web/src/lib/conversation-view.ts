import type { ConversationMessage, ServerEvent } from '@agent-chat/shared';

/** The open conversation as the screen shows it. It is loading until the server sends its history. */
export interface ConversationView {
  readonly conversationId: string | null;
  readonly messages: readonly ConversationMessage[];
  readonly isLoading: boolean;
  readonly isRunning: boolean;
  /** The message the agent is writing right now; null while it thinks or works. */
  readonly writingId: string | null;
  readonly error: string | null;
}

export type ConversationViewAction =
  | { readonly type: 'open'; readonly conversationId: string | null }
  | { readonly type: 'send' }
  | { readonly type: 'receive'; readonly event: ServerEvent };

/** Whether a tool call is under way; a background command can be, after the agent's turn has ended. */
export function hasRunningTool({ messages }: Pick<ConversationView, 'messages'>): boolean {
  return messages.some((message) => message.role === 'tool_use' && message.status === 'running');
}

export const noConversationView: ConversationView = {
  conversationId: null,
  messages: [],
  isLoading: false,
  isRunning: false,
  writingId: null,
  error: null
};

function appendText(messages: readonly ConversationMessage[], messageId: string, delta: string): readonly ConversationMessage[] {
  return messages.map((message) =>
    message.id === messageId && message.role === 'assistant' ? { ...message, content: message.content + delta } : message
  );
}

function receive(state: ConversationView, event: ServerEvent): ConversationView {
  // An event of the conversation that was open a moment ago can still arrive; an error without a conversation is about this one.
  if (event.type === 'connected' || (event.conversationId !== null && event.conversationId !== state.conversationId)) {
    return state;
  }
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

export function conversationViewReducer(state: ConversationView, action: ConversationViewAction): ConversationView {
  switch (action.type) {
    case 'open':
      return { ...noConversationView, conversationId: action.conversationId, isLoading: action.conversationId !== null };
    case 'send':
      return { ...state, isRunning: true, error: null };
    case 'receive':
      return receive(state, action.event);
  }
}
