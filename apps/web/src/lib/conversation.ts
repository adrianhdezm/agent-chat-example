import type { ChatMessage, ServerEvent, ToolInput } from '@agent-chat/shared';

export type SpokenMessage = Pick<ChatMessage, 'role' | 'content'>;

export interface ToolUse {
  readonly role: 'tool_use';
  readonly toolName: string;
  readonly toolInput: ToolInput;
}

/** The open chat as the screen shows it. It is loading from the user's message until the agent answers. */
export interface Conversation {
  readonly chatId: string | null;
  /** Only ever added to or replaced whole, so an entry's index identifies it. */
  readonly messages: readonly (SpokenMessage | ToolUse)[];
  readonly isLoading: boolean;
  readonly error: string | null;
}

export type ConversationAction =
  { readonly type: 'open'; readonly chatId: string | null } | { readonly type: 'receive'; readonly event: ServerEvent };

export const noConversation: Conversation = { chatId: null, messages: [], isLoading: false, error: null };

function receive(state: Conversation, event: ServerEvent): Conversation {
  // An event of the chat that was open a moment ago can still arrive; an error without a chat is about this one.
  if (event.type === 'connected' || (event.chatId !== null && event.chatId !== state.chatId)) {
    return state;
  }
  switch (event.type) {
    case 'history':
      // Also follows a reconnect, which may have missed the end of the turn.
      return { ...state, messages: event.messages, isLoading: false, error: null };
    case 'user_message':
      return { ...state, messages: [...state.messages, { role: 'user', content: event.content }], isLoading: true, error: null };
    case 'assistant_message':
      return { ...state, messages: [...state.messages, { role: 'assistant', content: event.content }], isLoading: false };
    case 'tool_use': {
      const { toolName, toolInput } = event;
      return { ...state, messages: [...state.messages, { role: 'tool_use', toolName, toolInput }] };
    }
    case 'result':
      return { ...state, isLoading: false, error: event.success ? null : 'The agent stopped before it was done' };
    case 'error':
      return { ...state, isLoading: false, error: event.error };
  }
}

export function conversationReducer(state: Conversation, action: ConversationAction): Conversation {
  switch (action.type) {
    case 'open':
      return { ...noConversation, chatId: action.chatId };
    case 'receive':
      return receive(state, action.event);
  }
}
