import type { ServerEvent, ThreadMessage, ToolInput } from '@agent-chat/shared';

export type SpokenMessage = Pick<ThreadMessage, 'role' | 'content'>;

export interface ToolUse {
  readonly role: 'tool_use';
  readonly toolName: string;
  readonly toolInput: ToolInput;
}

/** The open thread as the screen shows it. */
export interface OpenThreadState {
  readonly threadId: string | null;
  /** Only ever added to or replaced whole, so an entry's index identifies it. */
  readonly messages: readonly (SpokenMessage | ToolUse)[];
  /** `opening` until its messages are in, `sending` until the server has a new one, `working` until the agent's turn ends. */
  readonly status: 'opening' | 'idle' | 'sending' | 'working';
  readonly error: string | null;
}

export type OpenThreadAction =
  | { readonly type: 'open'; readonly threadId: string }
  | { readonly type: 'deleted'; readonly threadId: string }
  | { readonly type: 'sent' }
  | { readonly type: 'receive'; readonly event: ServerEvent };

export const noOpenThread: OpenThreadState = { threadId: null, messages: [], status: 'idle', error: null };

function receive(state: OpenThreadState, event: ServerEvent): OpenThreadState {
  // An event of the thread that was open a moment ago can still arrive; an error without a thread is about this one.
  if (event.type === 'connected' || (event.threadId !== null && event.threadId !== state.threadId)) {
    return state;
  }
  switch (event.type) {
    case 'history':
      // Also follows a reconnect, which may have missed the end of the turn.
      return { ...state, messages: event.messages, status: event.isWorking ? 'working' : 'idle', error: null };
    case 'user_message':
      return { ...state, messages: [...state.messages, { role: 'user', content: event.content }], status: 'working', error: null };
    // The turn goes on after either, until its `result`.
    case 'assistant_message':
      return { ...state, messages: [...state.messages, { role: 'assistant', content: event.content }], status: 'working' };
    case 'tool_use': {
      const { toolName, toolInput } = event;
      return { ...state, messages: [...state.messages, { role: 'tool_use', toolName, toolInput }], status: 'working' };
    }
    case 'result':
      return { ...state, status: 'idle', error: event.success ? null : 'The agent stopped before it was done' };
    case 'error':
      return { ...state, status: 'idle', error: event.error };
  }
}

export function openThreadReducer(state: OpenThreadState, action: OpenThreadAction): OpenThreadState {
  switch (action.type) {
    case 'open':
      // Its messages come once, when it is first opened.
      return action.threadId === state.threadId ? state : { ...noOpenThread, threadId: action.threadId, status: 'opening' };
    case 'deleted':
      return action.threadId === state.threadId ? noOpenThread : state;
    case 'sent':
      return { ...state, status: 'sending' };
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
