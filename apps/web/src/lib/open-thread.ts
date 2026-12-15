import type { ServerEvent, ThreadMessage, ToolInput } from '@agent-chat/shared';

export type SpokenMessage = Pick<ThreadMessage, 'role' | 'content'>;

export interface ToolUse {
  readonly role: 'tool_use';
  readonly toolName: string;
  readonly toolInput: ToolInput;
}

/** The open thread as the screen shows it. It is loading from the user's message until the agent's turn ends. */
export interface OpenThreadState {
  readonly threadId: string | null;
  /** Only ever added to or replaced whole, so an entry's index identifies it. */
  readonly messages: readonly (SpokenMessage | ToolUse)[];
  readonly isLoading: boolean;
  readonly error: string | null;
}

export type OpenThreadAction =
  { readonly type: 'open'; readonly threadId: string | null } | { readonly type: 'receive'; readonly event: ServerEvent };

export const noOpenThread: OpenThreadState = { threadId: null, messages: [], isLoading: false, error: null };

function receive(state: OpenThreadState, event: ServerEvent): OpenThreadState {
  // An event of the thread that was open a moment ago can still arrive; an error without a thread is about this one.
  if (event.type === 'connected' || (event.threadId !== null && event.threadId !== state.threadId)) {
    return state;
  }
  switch (event.type) {
    case 'history':
      // Also follows a reconnect, which may have missed the end of the turn.
      return { ...state, messages: event.messages, isLoading: false, error: null };
    case 'user_message':
      return { ...state, messages: [...state.messages, { role: 'user', content: event.content }], isLoading: true, error: null };
    // The turn goes on after either, until its `result`. They also tell that one is under way when its thread is opened.
    case 'assistant_message':
      return { ...state, messages: [...state.messages, { role: 'assistant', content: event.content }], isLoading: true };
    case 'tool_use': {
      const { toolName, toolInput } = event;
      return { ...state, messages: [...state.messages, { role: 'tool_use', toolName, toolInput }], isLoading: true };
    }
    case 'result':
      return { ...state, isLoading: false, error: event.success ? null : 'The agent stopped before it was done' };
    case 'error':
      return { ...state, isLoading: false, error: event.error };
  }
}

export function openThreadReducer(state: OpenThreadState, action: OpenThreadAction): OpenThreadState {
  switch (action.type) {
    case 'open':
      return { ...noOpenThread, threadId: action.threadId };
    case 'receive':
      return receive(state, action.event);
  }
}

/** Tool calls the agent made one after the other, which the screen shows together. */
export interface ToolUseGroup {
  readonly role: 'tool_uses';
  readonly toolUses: readonly ToolUse[];
}

/** The messages in order, with each run of tool calls as one group. A new message only adds to the end, so indexes stay put. */
export function groupToolUses(messages: OpenThreadState['messages']): (SpokenMessage | ToolUseGroup)[] {
  return messages.reduce<(SpokenMessage | ToolUseGroup)[]>((blocks, message) => {
    const last = blocks.at(-1);
    if (message.role !== 'tool_use') {
      return [...blocks, message];
    }
    if (last?.role !== 'tool_uses') {
      return [...blocks, { role: 'tool_uses', toolUses: [message] }];
    }
    return [...blocks.slice(0, -1), { role: 'tool_uses', toolUses: [...last.toolUses, message] }];
  }, []);
}
