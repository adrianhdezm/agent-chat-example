import type { ServerEvent, ThreadMessage, ToolCallStatus, ToolInput, Turn } from '@cortex/protocol';

export interface SpokenMessage extends Pick<ThreadMessage, 'role' | 'content'> {
  /** Set on a reply the agent is still writing. */
  readonly isPartial?: boolean;
  /** Set on a message that waited for its turn, which can start while the reader is at something else. */
  readonly hasWaited?: boolean;
}

export interface ToolUse {
  readonly role: 'tool_use';
  readonly toolUseId: string;
  readonly toolName: string;
  readonly toolInput: ToolInput;
  /** `running` until it finishes; one still running when its turn ends was cut short. */
  readonly status: ToolCallStatus;
}

/** Where a turn of the agent ended, how, and what it took. */
export interface TurnEnd extends Turn {
  readonly role: 'turn_ended';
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
   * with `stopping` at the end of it when it was asked to stop. `not_found` when the URL names a thread there is not.
   */
  readonly status: 'not_found' | 'opening' | 'idle' | 'sending' | 'working' | 'stopping';
  /** Messages that wait for the agent's turn to end, in order; each joins the entries when its turn starts. */
  readonly queuedMessages: readonly string[];
  /** Messages sent that the server has not answered, in order. */
  readonly sentMessages: readonly string[];
  /** Messages the server refused, in order. They are nowhere else, so the message box takes them back. */
  readonly refusedMessages: readonly string[];
  readonly error: string | null;
  /** The thread that was open until it was deleted, so that the URL lets it go too. */
  readonly goneThreadId: string | null;
  /** The agent picked for the thread before its first message, which sends it; null for the one the thread has. */
  readonly chosenAgentId: string | null;
  /** The environment picked for it, in the same way. */
  readonly chosenEnvironmentId: string | null;
  /** The branch that exists it is to start on there; null for a new one. */
  readonly chosenBranch: string | null;
  /** Whether its agent waits for the files of its environment. */
  readonly isPreparing: boolean;
  /** What holds the agent up in its turn, as a connection it has lost, until it goes on; null when nothing does. */
  readonly trouble: string | null;
}

export type OpenThreadAction =
  | { readonly type: 'opened'; readonly threadId: string }
  | { readonly type: 'closed' }
  | { readonly type: 'not_found' }
  | { readonly type: 'deleted'; readonly threadId: string }
  | { readonly type: 'sent'; readonly content: string }
  | { readonly type: 'stop_requested' }
  | { readonly type: 'agent_chosen'; readonly agentId: string }
  | { readonly type: 'environment_chosen'; readonly environmentId: string }
  | { readonly type: 'branch_chosen'; readonly branch: string | null }
  | { readonly type: 'received'; readonly event: ServerEvent };

export const noOpenThread: OpenThreadState = {
  threadId: null,
  entries: [],
  status: 'idle',
  queuedMessages: [],
  sentMessages: [],
  refusedMessages: [],
  error: null,
  goneThreadId: null,
  chosenAgentId: null,
  chosenEnvironmentId: null,
  chosenBranch: null,
  isPreparing: false,
  trouble: null
};

/** Whether anything has been said in the thread, which fixes its agent. */
export function hasMessages({ entries }: Pick<OpenThreadState, 'entries'>): boolean {
  return entries.some(({ role }) => role === 'user' || role === 'assistant');
}

function closeGone(state: OpenThreadState): OpenThreadState {
  return { ...noOpenThread, goneThreadId: state.threadId };
}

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
function addReply(entries: readonly ThreadEntry[], { role, content }: ThreadMessage): readonly ThreadEntry[] {
  const partial = entries.findLastIndex(isPartialReply);
  return partial === -1 ? [...entries, { role, content }] : entries.with(partial, { role, content });
}

/** What the agent wrote of a reply it did not finish stays, as it is. */
function keepPartialReply(entries: readonly ThreadEntry[]): readonly ThreadEntry[] {
  return entries.map((entry) => (isPartialReply(entry) ? { role: entry.role, content: entry.content } : entry));
}

/** Adds a message of the user's, which may be the first of those that waited. */
function addUserMessage(state: OpenThreadState, { role, content }: ThreadMessage): Pick<OpenThreadState, 'entries' | 'queuedMessages'> {
  const [first, ...rest] = state.queuedMessages;
  if (first !== content) {
    return { entries: [...state.entries, { role, content }], queuedMessages: state.queuedMessages };
  }
  return { entries: [...state.entries, { role, content, hasWaited: true }], queuedMessages: rest };
}

/** Marks the last call with that id: Codex uses its ids again in each turn. */
function finishTool(entries: readonly ThreadEntry[], toolUseId: string, isError: boolean): readonly ThreadEntry[] {
  const last = entries.findLastIndex((entry) => entry.role === 'tool_use' && entry.toolUseId === toolUseId);
  return entries.map((entry, index) =>
    index === last && entry.role === 'tool_use' ? { ...entry, status: isError ? 'failed' : 'done' } : entry
  );
}

function turnEndOf({ outcome, durationMs, inputTokens, cachedInputTokens, outputTokens }: Turn): TurnEnd {
  return { role: 'turn_ended', outcome, durationMs, inputTokens, cachedInputTokens, outputTokens };
}

/**
 * What was said so far, with the tool calls and the ends of turns that came after each message, and the reply still being written. A
 * call comes before the end of the first turn that had not ended when it started.
 */
function entriesOf({ messages, turns, toolCalls, partialReply }: Extract<ServerEvent, { type: 'subscribed' }>): readonly ThreadEntry[] {
  const entriesAfter = (messageId: string | null): ThreadEntry[] => {
    const toolUses = toolCalls
      .filter(({ lastMessageId }) => lastMessageId === messageId)
      .map(({ toolUseId, toolName, toolInput, status, turnsBefore }) => ({
        turn: turnsBefore,
        entry: { role: 'tool_use' as const, toolUseId, toolName, toolInput, status }
      }));
    const turnEnds = turns
      .map((turn, index) => ({ turn: index, lastMessageId: turn.lastMessageId, entry: turnEndOf(turn) }))
      .filter(({ lastMessageId }) => lastMessageId === messageId);
    // The sort keeps the order of equals, so the calls of a turn stay before its end.
    return [...toolUses, ...turnEnds].sort((one, other) => one.turn - other.turn).map(({ entry }) => entry);
  };
  const entries = [...entriesAfter(null), ...messages.flatMap((message) => [message, ...entriesAfter(message.id)])];
  return partialReply === null ? entries : [...entries, { role: 'assistant', content: partialReply, isPartial: true }];
}

type ContentEvent = Extract<
  ServerEvent,
  {
    type: 'message_queued' | 'message_added' | 'message_delta' | 'tool_started' | 'tool_finished' | 'preparing_started' | 'preparing_ended';
  }
>;

/** The messages sent, without one the server has by now. */
function withoutSent(sentMessages: readonly string[], content: string): readonly string[] {
  const index = sentMessages.indexOf(content);
  return index === -1 ? sentMessages : sentMessages.toSpliced(index, 1);
}

/** Adds what someone said, or what the agent did. */
function addContent(state: OpenThreadState, event: ContentEvent): OpenThreadState {
  // The agent has a message of the user's, and works on it now or once its turn is over.
  const status = state.status === 'sending' ? 'working' : state.status;
  switch (event.type) {
    case 'message_queued':
      return {
        ...state,
        queuedMessages: [...state.queuedMessages, event.content],
        sentMessages: withoutSent(state.sentMessages, event.content),
        status,
        error: null
      };
    case 'message_added':
      if (event.message.role === 'user') {
        const sentMessages = withoutSent(state.sentMessages, event.message.content);
        return { ...state, ...addUserMessage(state, event.message), sentMessages, status, error: null };
      }
      return { ...state, entries: addReply(state.entries, event.message) };
    case 'message_delta':
      return { ...state, entries: addToReply(state.entries, event.text) };
    case 'preparing_started':
    case 'preparing_ended':
      return { ...state, isPreparing: event.type === 'preparing_started' };
    case 'tool_started': {
      const { toolUseId, toolName, toolInput } = event;
      return { ...state, entries: [...state.entries, { role: 'tool_use', toolUseId, toolName, toolInput, status: 'running' }] };
    }
    case 'tool_finished':
      return { ...state, entries: finishTool(state.entries, event.toolUseId, event.isError) };
  }
}

/**
 * The server does not have the thread: it was deleted elsewhere while it was still in the list, or the server started again. One that
 * was being read stays, with the reason and with what waited, so that nothing written is lost.
 */
function loseThread(state: OpenThreadState, reason: string): OpenThreadState {
  if (state.status === 'opening' || state.status === 'not_found') {
    return { ...noOpenThread, threadId: state.threadId, status: 'not_found' };
  }
  const unanswered = state.queuedMessages.map((content) => ({ role: 'user' as const, content, hasWaited: true }));
  return { ...state, entries: [...keepPartialReply(state.entries), ...unanswered], status: 'idle', queuedMessages: [], error: reason };
}

/** Takes a refusal for that of the oldest message without an answer, if there is one: the server answers in order. */
function refuse(state: OpenThreadState, { threadId, reason }: Extract<ServerEvent, { type: 'command_rejected' }>): OpenThreadState {
  const [refused, ...sentMessages] = state.sentMessages;
  const next = refused === undefined ? state : { ...state, sentMessages, refusedMessages: [...state.refusedMessages, refused] };
  return threadId === null ? { ...next, status: 'idle', error: reason } : loseThread(next, reason);
}

function receive(current: OpenThreadState, event: ServerEvent): OpenThreadState {
  // An event of the thread that was open a moment ago can still arrive; a rejection without a thread is about this one.
  if (!('threadId' in event) || (event.threadId !== null && event.threadId !== current.threadId)) {
    return current;
  }
  // A message that waits says nothing of the agent; anything else it would not do while it is held up.
  const state = event.type === 'message_queued' ? current : { ...current, trouble: null };
  switch (event.type) {
    case 'subscribed': {
      // Also follows a reconnect, which may have missed the end of the turn.
      const { isWorking, isPreparing, queuedMessages } = event;
      const received = [...event.messages.map(({ content }) => content), ...queuedMessages];
      return {
        ...state,
        entries: entriesOf(event),
        status: isWorking ? 'working' : 'idle',
        isPreparing,
        queuedMessages,
        sentMessages: state.sentMessages.filter((content) => !received.includes(content)),
        error: null
      };
    }
    case 'turn_started':
      return { ...state, status: 'working' };
    case 'turn_ended':
      return {
        ...state,
        entries: [...keepPartialReply(state.entries), turnEndOf(event)],
        status: 'idle',
        // What was said during the turn stays until the next message: the turn may be over before it is read.
        error: event.outcome === 'failed' ? 'The agent stopped before it was done' : state.error
      };
    case 'thread_deleted':
      return closeGone(state);
    case 'command_rejected':
      return refuse(state, event);
    case 'agent_failed':
      return { ...state, entries: keepPartialReply(state.entries), status: 'idle', error: event.message };
    case 'agent_trouble':
      return { ...state, trouble: event.message };
    case 'agent_reset':
      // Said, not failed: the agent goes on with the turn.
      return { ...state, error: event.message };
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
      return noOpenThread;
    case 'not_found':
      return { ...noOpenThread, status: 'not_found' };
    case 'deleted':
      // Another one may have been opened before the server answered.
      return action.threadId === state.threadId ? closeGone(state) : state;
    case 'sent':
      // One sent while the agent works waits: the agent is still on its turn.
      return {
        ...state,
        sentMessages: [...state.sentMessages, action.content],
        status: state.status === 'idle' ? 'sending' : state.status
      };
    case 'stop_requested':
      return { ...state, status: 'stopping' };
    case 'agent_chosen':
      return { ...state, chosenAgentId: action.agentId };
    case 'environment_chosen':
      // Its branches are others.
      return { ...state, chosenEnvironmentId: action.environmentId, chosenBranch: null };
    case 'branch_chosen':
      return { ...state, chosenBranch: action.branch };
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
