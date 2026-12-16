import type { ServerEvent, ThreadMessage, ToolInput } from '@agent-chat/protocol';

export type SpokenMessage = Pick<ThreadMessage, 'role' | 'content'>;

export interface ToolUse {
  readonly role: 'tool_use';
  readonly toolName: string;
  readonly toolInput: ToolInput;
}

/** Where the agent was stopped. Like tool calls, it is not kept: it is gone once the thread is opened again. */
export interface TurnStop {
  readonly role: 'stopped';
}

/** The open thread as the screen shows it. */
export interface OpenThreadState {
  readonly threadId: string | null;
  /** Only ever added to or replaced whole, so an entry's index identifies it. */
  readonly messages: readonly (SpokenMessage | ToolUse | TurnStop)[];
  /**
   * `opening` until its messages are in, `sending` until the server has a new one, `working` until the agent's turn ends,
   * with `stopping` at the end of it when it was asked to stop.
   */
  readonly status: 'opening' | 'idle' | 'sending' | 'working' | 'stopping';
  readonly error: string | null;
}

export type OpenThreadAction =
  | { readonly type: 'open'; readonly threadId: string }
  | { readonly type: 'deleted'; readonly threadId: string }
  | { readonly type: 'sent' }
  | { readonly type: 'stopRequested' }
  | { readonly type: 'receive'; readonly event: ServerEvent };

export const noOpenThread: OpenThreadState = { threadId: null, messages: [], status: 'idle', error: null };

/** The turn goes on until `turn_ended`; what still comes in after a request to stop does not take that back. */
function turnStatus({ status }: OpenThreadState): OpenThreadState['status'] {
  return status === 'stopping' ? 'stopping' : 'working';
}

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
      return { ...state, messages: [...state.messages, { role: 'user', content: event.content }], status: turnStatus(state), error: null };
    case 'assistant_message':
      return { ...state, messages: [...state.messages, { role: 'assistant', content: event.content }], status: turnStatus(state) };
    case 'tool_use': {
      const { toolName, toolInput } = event;
      return { ...state, messages: [...state.messages, { role: 'tool_use', toolName, toolInput }], status: turnStatus(state) };
    }
    case 'turn_ended':
      return {
        ...state,
        messages: event.outcome === 'stopped' ? [...state.messages, { role: 'stopped' }] : state.messages,
        status: 'idle',
        error: event.outcome === 'failed' ? 'The agent stopped before it was done' : null
      };
    case 'error':
      return { ...state, status: 'idle', error: event.message };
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
    case 'stopRequested':
      return { ...state, status: 'stopping' };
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
export function groupToolUses(messages: OpenThreadState['messages']): (SpokenMessage | TurnStop | ToolUseGroup)[] {
  return messages.reduce<(SpokenMessage | TurnStop | ToolUseGroup)[]>((blocks, message) => {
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
