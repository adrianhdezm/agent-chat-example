import type { ServerEvent, ThreadMessage, ToolInput, TurnOutcome } from '@agent-chat/protocol';

export interface SpokenMessage extends Pick<ThreadMessage, 'role' | 'content'> {
  /** Set on a reply the agent is still writing. */
  readonly isPartial?: boolean;
}

export interface ToolUse {
  readonly role: 'tool_use';
  readonly toolUseId: string;
  readonly toolName: string;
  readonly toolInput: ToolInput;
  /** `running` until it finishes; one still running when its turn ends was cut short. */
  readonly status: 'running' | 'done' | 'failed';
}

/** Where a turn of the agent ended, how, and what it took. Like tool calls, it is not kept: it is gone once the thread is opened again. */
export interface TurnEnd {
  readonly role: 'turn_ended';
  readonly outcome: TurnOutcome;
  readonly durationMs: number;
  readonly inputTokens: number;
  /** The part of `inputTokens` that was read from the cache. */
  readonly cachedInputTokens: number;
  readonly outputTokens: number;
}

/** Anything the screen shows in a thread: what was said, and what happened in between. */
export type ThreadEntry = SpokenMessage | ToolUse | TurnEnd;

/** The open thread as the screen shows it. */
export interface OpenThreadState {
  readonly threadId: string | null;
  /**
   * Added to at the end, or replaced whole. An entry may change where it is, as a reply while it is written and a tool call once it
   * finishes, so its index identifies it.
   */
  readonly entries: readonly ThreadEntry[];
  /**
   * `opening` until its messages are in, `sending` until the server has a new one, `working` until the agent's turn ends,
   * with `stopping` at the end of it when it was asked to stop.
   */
  readonly status: 'opening' | 'idle' | 'sending' | 'working' | 'stopping';
  /** Messages that wait for the agent's turn to end, in order; each joins the entries when its turn starts. */
  readonly queuedMessages: readonly string[];
  readonly error: string | null;
}

export type OpenThreadAction =
  | { readonly type: 'opened'; readonly threadId: string }
  | { readonly type: 'closed'; readonly threadId: string }
  | { readonly type: 'sent' }
  | { readonly type: 'stop_requested' }
  | { readonly type: 'received'; readonly event: ServerEvent };

export const noOpenThread: OpenThreadState = { threadId: null, entries: [], status: 'idle', queuedMessages: [], error: null };

function isPartialReply(entry: ThreadEntry | undefined): entry is SpokenMessage {
  return entry?.role === 'assistant' && entry.isPartial === true;
}

/** Adds a piece to the reply being written, which starts with the first. */
function addToReply(entries: readonly ThreadEntry[], text: string): readonly ThreadEntry[] {
  const last = entries.at(-1);
  if (isPartialReply(last)) {
    return [...entries.slice(0, -1), { ...last, content: last.content + text }];
  }
  return [...entries, { role: 'assistant', content: text, isPartial: true }];
}

/** Puts a whole message where its reply was being written, or at the end. */
function addMessage(entries: readonly ThreadEntry[], { role, content }: ThreadMessage): readonly ThreadEntry[] {
  const partial = role === 'assistant' ? entries.findLastIndex(isPartialReply) : -1;
  return partial === -1 ? [...entries, { role, content }] : entries.with(partial, { role, content });
}

function finishTool(entries: readonly ThreadEntry[], toolUseId: string, isError: boolean): readonly ThreadEntry[] {
  return entries.map((entry) =>
    entry.role === 'tool_use' && entry.toolUseId === toolUseId ? { ...entry, status: isError ? 'failed' : 'done' } : entry
  );
}

/** What the agent wrote of a reply it did not finish stays, as it is. */
function endTurn(entries: readonly ThreadEntry[], turnEnd: TurnEnd): readonly ThreadEntry[] {
  const { outcome, durationMs, inputTokens, cachedInputTokens, outputTokens } = turnEnd;
  const kept = entries.map((entry) => (isPartialReply(entry) ? { role: entry.role, content: entry.content } : entry));
  return [...kept, { role: 'turn_ended', outcome, durationMs, inputTokens, cachedInputTokens, outputTokens }];
}

type ContentEvent = Extract<ServerEvent, { type: 'message_queued' | 'message_added' | 'message_delta' | 'tool_started' | 'tool_finished' }>;

/** Adds what someone said, or what the agent did. */
function addContent(state: OpenThreadState, event: ContentEvent): OpenThreadState {
  // The agent has a message of the user's, and works on it now or once its turn is over.
  const status = state.status === 'sending' ? 'working' : state.status;
  switch (event.type) {
    case 'message_queued':
      return { ...state, queuedMessages: [...state.queuedMessages, event.content], status, error: null };
    case 'message_added':
      if (event.message.role === 'user') {
        const [first, ...rest] = state.queuedMessages;
        const queuedMessages = first === event.message.content ? rest : state.queuedMessages;
        return { ...state, entries: addMessage(state.entries, event.message), queuedMessages, status, error: null };
      }
      return { ...state, entries: addMessage(state.entries, event.message) };
    case 'message_delta':
      return { ...state, entries: addToReply(state.entries, event.text) };
    case 'tool_started': {
      const { toolUseId, toolName, toolInput } = event;
      return { ...state, entries: [...state.entries, { role: 'tool_use', toolUseId, toolName, toolInput, status: 'running' }] };
    }
    case 'tool_finished':
      return { ...state, entries: finishTool(state.entries, event.toolUseId, event.isError) };
  }
}

function receive(state: OpenThreadState, event: ServerEvent): OpenThreadState {
  // An event of the thread that was open a moment ago can still arrive; a rejection without a thread is about this one.
  if (event.type === 'connected' || (event.threadId !== null && event.threadId !== state.threadId)) {
    return state;
  }
  switch (event.type) {
    case 'subscribed': {
      // Also follows a reconnect, which may have missed the end of the turn.
      const { messages, partialReply, isWorking, queuedMessages } = event;
      const entries =
        partialReply === null ? messages : [...messages, { role: 'assistant' as const, content: partialReply, isPartial: true }];
      return { ...state, entries, status: isWorking ? 'working' : 'idle', queuedMessages, error: null };
    }
    case 'turn_started':
      return { ...state, status: 'working' };
    case 'turn_ended':
      return {
        ...state,
        entries: endTurn(state.entries, { ...event, role: 'turn_ended' }),
        status: 'idle',
        error: event.outcome === 'failed' ? 'The agent stopped before it was done' : null
      };
    case 'thread_deleted':
      return noOpenThread;
    case 'command_rejected':
      return { ...state, status: 'idle', error: event.reason };
    case 'agent_failed':
      return { ...state, status: 'idle', error: event.message };
    default:
      return addContent(state, event);
  }
}

export function openThreadReducer(state: OpenThreadState, action: OpenThreadAction): OpenThreadState {
  switch (action.type) {
    case 'opened':
      // Its messages come once, when it is first opened.
      return action.threadId === state.threadId ? state : { ...noOpenThread, threadId: action.threadId, status: 'opening' };
    case 'closed':
      return action.threadId === state.threadId ? noOpenThread : state;
    case 'sent':
      return { ...state, status: 'sending' };
    case 'stop_requested':
      return { ...state, status: 'stopping' };
    case 'received':
      return receive(state, action.event);
  }
}

/** Tool calls the agent made one after the other, which the screen shows together. */
export interface ToolUseGroup {
  readonly role: 'tool_uses';
  readonly toolUses: readonly ToolUse[];
}

/** The entries in order, with each run of tool calls as one group. A new entry only adds to the end, so indexes stay put. */
export function groupToolUses(entries: readonly ThreadEntry[]): (Exclude<ThreadEntry, ToolUse> | ToolUseGroup)[] {
  return entries.reduce<(Exclude<ThreadEntry, ToolUse> | ToolUseGroup)[]>((blocks, entry) => {
    const last = blocks.at(-1);
    if (entry.role !== 'tool_use') {
      return [...blocks, entry];
    }
    if (last?.role !== 'tool_uses') {
      return [...blocks, { role: 'tool_uses', toolUses: [entry] }];
    }
    return [...blocks.slice(0, -1), { role: 'tool_uses', toolUses: [...last.toolUses, entry] }];
  }, []);
}
