import type {
  Effort,
  ModelId,
  QueuedMessage,
  SentMessage,
  ServerEvent,
  ThreadFile,
  ThreadMessage,
  ToolCallStatus,
  ToolInput,
  Turn
} from '@cortex/protocol';

import { type RunChange, runChange } from '~/helpers/run.helper';
import { t } from '~/i18n/i18n';
import { lastRun } from '~/state/open-thread/open-thread.selectors';

export interface SpokenMessage extends Pick<ThreadMessage, 'role' | 'content'> {
  /** The server's id for it, and when it was said there: none while only this client has it. A thread is rewound to a message by its id. */
  readonly id?: string;
  readonly createdAt?: string;
  /** Set on a reply the agent is still writing. */
  readonly isPartial?: boolean;
  /** The files that go with a message of the user's. */
  readonly files?: readonly ThreadFile[];
  /** Set on a message that waited for its turn, which can start while the reader is at something else. */
  readonly hasWaited?: boolean;
  /** The model the turn of a message of the user's runs on, and the effort that model works with, when the server says. */
  readonly model?: ModelId | null;
  readonly effort?: Effort | null;
  /** What the thread went on to with a message whose turn runs on another model, or with another effort: "Switched to" is said above it. */
  readonly switched?: RunChange;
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
  /** The model that ran it and the effort it worked with, when the messages before its end say: its footer names them. */
  readonly model?: ModelId;
  readonly effort?: Effort;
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
  /**
   * Messages that wait for the agent's turn to end, in order, those that are to go now first; each joins the entries when its turn
   * starts, or when it is given to the agent in the turn under way.
   */
  readonly queuedMessages: readonly QueuedMessage[];
  /** The message that waits which this client asked to take out to edit it, by the id of its `send`, until the server says it is out. */
  readonly editRequest: string | null;
  /** The message that was taken out of the queue to be edited, which the message box has until it is sent again. */
  readonly editedMessage: SentMessage | null;
  /** Messages sent that the server has not answered, in order, each with the id of its `send`, which the answer gives back. */
  readonly sentMessages: readonly SentMessage[];
  /** Messages the server refused, in order. They are nowhere else, so the message box takes them back. */
  readonly refusedMessages: readonly SentMessage[];
  readonly error: string | null;
  /** The thread that was open until it was deleted, so that the URL lets it go too. */
  readonly goneThreadId: string | null;
  /** The agent picked for the thread before its first message, which sends it; null for the one the thread has. */
  readonly chosenAgentId: string | null;
  /** The model picked for the thread, which its next message sends; null for the one the thread, or the agent picked, has. */
  readonly chosenModel: ModelId | null;
  /** The effort picked for the thread's model, which its next message sends; null for the one the thread, or the agent picked, asks for. */
  readonly chosenEffort: Effort | null;
  /** The model and the effort that went with the last message sent, until the server says the turn of one of the user's has started. */
  readonly sentModel: ModelId | null;
  readonly sentEffort: Effort | null;
  /** What holds the agent up in its turn, as a connection it has lost, until it goes on; null when nothing does. */
  readonly trouble: string | null;
}

export type OpenThreadAction =
  | { readonly type: 'opened'; readonly threadId: string }
  | { readonly type: 'closed' }
  | { readonly type: 'not_found' }
  | { readonly type: 'deleted'; readonly threadId: string }
  | {
      readonly type: 'sent';
      readonly content: string;
      readonly files: readonly ThreadFile[];
      readonly commandId: string;
      readonly model: ModelId | null;
      readonly effort: Effort | null;
      /** Whether it was written elsewhere than in the message box, and so is not the one that had taken out of the queue. */
      readonly isAside: boolean;
    }
  | { readonly type: 'stop_requested' }
  /** A message that waits was asked out of the queue, to be edited: `commandId` is the id of its `send`. */
  | { readonly type: 'edit_requested'; readonly commandId: string }
  | { readonly type: 'agent_chosen'; readonly agentId: string }
  | { readonly type: 'model_chosen'; readonly model: ModelId }
  | { readonly type: 'effort_chosen'; readonly effort: Effort }
  /** The picks are taken back: the thread stays on the model and the effort it has. */
  | { readonly type: 'switch_undone' }
  | { readonly type: 'received'; readonly event: ServerEvent };

export const noOpenThread: OpenThreadState = {
  threadId: null,
  entries: [],
  status: 'idle',
  queuedMessages: [],
  editRequest: null,
  editedMessage: null,
  sentMessages: [],
  refusedMessages: [],
  error: null,
  goneThreadId: null,
  chosenAgentId: null,
  chosenModel: null,
  chosenEffort: null,
  sentModel: null,
  sentEffort: null,
  trouble: null
};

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

/** What the turn of a message runs with, and what the thread was switched to with it when the messages before it ran with another. */
function runOf(
  entries: readonly ThreadEntry[],
  { model, effort }: Pick<ThreadMessage, 'model' | 'effort'>
): Pick<SpokenMessage, 'model' | 'effort' | 'switched'> {
  if (model === null) {
    return {};
  }
  const before = lastRun(entries);
  const switched = before === undefined ? null : runChange(before, { model, effort });
  return { model, effort, ...(switched === null ? {} : { switched }) };
}

/**
 * Adds a message of the user's, which may be one of those that waited: its `send` says so. It waits no longer then, and one that was
 * asked out of the queue to be edited is not: it was said first.
 */
function addUserMessage(
  state: OpenThreadState,
  { id, role, content, files, commandId, model, effort, createdAt }: ThreadMessage
): Pick<OpenThreadState, 'entries' | 'queuedMessages' | 'editRequest'> {
  const { queuedMessages, editRequest } = state;
  const entry = { id, role, content, files, createdAt, ...runOf(state.entries, { model, effort }) };
  if (!queuedMessages.some((queued) => queued.commandId === commandId)) {
    return { entries: [...state.entries, entry], queuedMessages, editRequest };
  }
  return {
    entries: [...state.entries, { ...entry, hasWaited: true }],
    queuedMessages: queuedMessages.filter((queued) => queued.commandId !== commandId),
    editRequest: editRequest === commandId ? null : editRequest
  };
}

/**
 * The messages that wait, as the server says they are by now. One that this client asked out of the queue to edit it, and that is
 * out, goes to the message box: had its turn started instead, its `message_added` would have said so first.
 */
function changeQueue(state: OpenThreadState, queuedMessages: readonly QueuedMessage[]): OpenThreadState {
  const asked = state.queuedMessages.find(({ commandId }) => commandId === state.editRequest);
  if (asked === undefined || queuedMessages.some(({ commandId }) => commandId === asked.commandId)) {
    return { ...state, queuedMessages };
  }
  return {
    ...state,
    queuedMessages,
    editRequest: null,
    editedMessage: { content: asked.content, files: asked.files, commandId: asked.commandId }
  };
}

/** Marks the last call with that id: Codex uses its ids again in each turn. */
function finishTool(entries: readonly ThreadEntry[], toolUseId: string, isError: boolean): readonly ThreadEntry[] {
  const last = entries.findLastIndex((entry) => entry.role === 'tool_use' && entry.toolUseId === toolUseId);
  return entries.map((entry, index) =>
    index === last && entry.role === 'tool_use' ? { ...entry, status: isError ? 'failed' : 'done' } : entry
  );
}

/**
 * The end of a turn, with the model that ran it and its effort: those of the last message of the user's before it, which started the turn or the
 * session the agent began it in.
 */
function turnEndOf(
  before: readonly ThreadEntry[],
  { outcome, durationMs, inputTokens, cachedInputTokens, cacheWriteInputTokens, outputTokens }: Turn
): TurnEnd {
  const run = lastRun(before);
  const ranWith = run === undefined ? {} : { model: run.model, ...(run.effort === null ? {} : { effort: run.effort }) };
  return { role: 'turn_ended', outcome, durationMs, inputTokens, cachedInputTokens, cacheWriteInputTokens, outputTokens, ...ranWith };
}

/** What was said so far, with the tool calls and the ends of turns among it, in the order the server kept them, and the reply still being written. */
function entriesOf({ messages, turns, toolCalls, partialReply }: Extract<ServerEvent, { type: 'subscribed' }>): readonly ThreadEntry[] {
  // Each as a function of those before it: they tell whether a message switched the model, and which one ran a turn.
  const kept: { seq: number; entryAfter: (before: readonly ThreadEntry[]) => ThreadEntry }[] = [
    ...messages.map((message) => ({
      seq: message.seq,
      entryAfter: (before: readonly ThreadEntry[]) => (message.role === 'user' ? { ...message, ...runOf(before, message) } : message)
    })),
    ...turns.map((turn) => ({ seq: turn.seq, entryAfter: (before: readonly ThreadEntry[]) => turnEndOf(before, turn) })),
    ...toolCalls.map(({ toolUseId, toolName, toolInput, status, seq }) => ({
      seq,
      entryAfter: () => ({ role: 'tool_use' as const, toolUseId, toolName, toolInput, status })
    }))
  ];
  const entries = kept
    .toSorted((one, other) => one.seq - other.seq)
    .reduce<readonly ThreadEntry[]>((before, { entryAfter }) => [...before, entryAfter(before)], []);
  return partialReply === null ? entries : [...entries, { role: 'assistant', content: partialReply, isPartial: true }];
}

type ContentEvent = Extract<
  ServerEvent,
  {
    type: 'message_queued' | 'message_added' | 'message_delta' | 'tool_started' | 'tool_finished';
  }
>;

/** The messages sent, without the one of that `send`, which the server has by now. */
function withoutSent(sentMessages: readonly SentMessage[], commandId: string | null): readonly SentMessage[] {
  return sentMessages.filter((sent) => sent.commandId !== commandId);
}

/** Adds what someone said, or what the agent did. */
function addContent(state: OpenThreadState, event: ContentEvent): OpenThreadState {
  // The agent has a message of the user's, and works on it now or once its turn is over.
  const status = state.status === 'sending' ? 'working' : state.status;
  switch (event.type) {
    case 'message_queued':
      return {
        ...state,
        queuedMessages: [
          ...state.queuedMessages,
          { content: event.content, files: event.files, commandId: event.commandId, isNext: false }
        ],
        sentMessages: withoutSent(state.sentMessages, event.commandId),
        status,
        error: null
      };
    case 'message_added':
      if (event.message.role === 'user') {
        const sentMessages = withoutSent(state.sentMessages, event.message.commandId);
        // The messages say what the thread runs with from here, once one starts a turn: one given to the turn under way names no model.
        const run = event.message.model === null ? {} : { sentModel: null, sentEffort: null };
        return { ...state, ...addUserMessage(state, event.message), sentMessages, ...run, status, error: null };
      }
      return { ...state, entries: addReply(state.entries, event.message) };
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

/**
 * The server does not have the thread: it was deleted elsewhere while it was still in the list, or the server started again. One that
 * was being read stays, with the reason and with what waited, so that nothing written is lost.
 */
function loseThread(state: OpenThreadState, reason: string): OpenThreadState {
  if (state.status === 'opening' || state.status === 'not_found') {
    return { ...noOpenThread, threadId: state.threadId, status: 'not_found' };
  }
  const unanswered = state.queuedMessages.map(({ content, files }) => ({ role: 'user' as const, content, files, hasWaited: true }));
  return {
    ...state,
    entries: [...keepPartialReply(state.entries), ...unanswered],
    status: 'idle',
    queuedMessages: [],
    editRequest: null,
    error: reason
  };
}

/** Gives the message box back a message the server refused, which the refusal names by the id of its `send`. */
function refuse(
  state: OpenThreadState,
  { threadId, commandId, reason }: Extract<ServerEvent, { type: 'command_rejected' }>
): OpenThreadState {
  const refused = state.sentMessages.find((sent) => sent.commandId === commandId);
  if (refused === undefined) {
    return threadId === null ? { ...state, status: 'idle', error: reason } : loseThread(state, reason);
  }
  return {
    ...state,
    sentMessages: withoutSent(state.sentMessages, commandId),
    refusedMessages: [...state.refusedMessages, refused],
    // What went with it was refused with it.
    sentModel: null,
    sentEffort: null,
    // Nothing else is: the agent goes on with its turn, and with what waits. Were the thread gone, a `thread_deleted` says so, or the
    // answer to the next `subscribe`.
    status: state.status === 'sending' ? 'idle' : state.status,
    error: reason
  };
}

/** What holds the agent up, after an event: the messages that wait and an MCP server that failed say nothing of it, and anything else it would not do while it is held up. */
function troubleAfter(trouble: string | null, { type }: ServerEvent): string | null {
  return type === 'message_queued' || type === 'queue_changed' || type === 'mcp_server_failed' ? trouble : null;
}

/** Whether an event is of the open thread: one of the thread that was open a moment ago can still arrive. A rejection without a thread is about this one. */
function isOfThread(event: ServerEvent, threadId: string | null): event is Extract<ServerEvent, { threadId: string | null }> {
  return 'threadId' in event && (event.threadId === null || event.threadId === threadId);
}

function receive(current: OpenThreadState, event: ServerEvent): OpenThreadState {
  if (!isOfThread(event, current.threadId)) {
    return current;
  }
  const state = { ...current, trouble: troubleAfter(current.trouble, event) };
  switch (event.type) {
    case 'subscribed': {
      // Also follows a reconnect, which may have missed the end of the turn, and a rewind, after which the thread holds less.
      const { isWorking, queuedMessages } = event;
      const received = new Set([...event.messages.map(({ commandId }) => commandId), ...queuedMessages.map(({ commandId }) => commandId)]);
      return {
        ...state,
        entries: entriesOf(event),
        status: isWorking ? 'working' : 'idle',
        queuedMessages,
        // Asked before the connection was lost, it may never have arrived: the message stays where the server says it is.
        editRequest: null,
        sentMessages: state.sentMessages.filter(({ commandId }) => !received.has(commandId)),
        error: null
      };
    }
    case 'queue_changed':
      return changeQueue(state, event.queuedMessages);
    case 'turn_started':
      return { ...state, status: 'working' };
    case 'turn_ended':
      return {
        ...state,
        entries: [...keepPartialReply(state.entries), turnEndOf(state.entries, event)],
        status: 'idle',
        // What was said during the turn stays until the next message: the turn may be over before it is read.
        error: event.outcome === 'failed' ? t('messages.agentStopped') : state.error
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
    case 'mcp_server_failed':
      // Said, not failed: the agent goes on with the turn.
      return { ...state, error: event.message };
    default:
      return addContent(state, event);
  }
}

/** A message is on its way to the server. One sent while the agent works waits: the agent is still on its turn. */
function sendMessage(state: OpenThreadState, action: Extract<OpenThreadAction, { type: 'sent' }>): OpenThreadState {
  // Refused, one that was to take the place of another comes back without its files: they are still with that one.
  const files = action.isAside ? [] : [...action.files];
  return {
    ...state,
    sentMessages: [...state.sentMessages, { content: action.content, files, commandId: action.commandId }],
    sentModel: action.model,
    sentEffort: action.effort,
    // What the message box had taken out of the queue is said again with it, as it is by now.
    editedMessage: action.isAside ? state.editedMessage : null,
    status: state.status === 'idle' ? 'sending' : state.status
  };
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
      return sendMessage(state, action);
    case 'stop_requested':
      return { ...state, status: 'stopping' };
    case 'edit_requested':
      return { ...state, editRequest: action.commandId };
    case 'agent_chosen':
      // Another agent has a model and an effort of its own, and may run on a harness with other models.
      return { ...state, chosenAgentId: action.agentId, chosenModel: null, chosenEffort: null };
    case 'model_chosen':
      return { ...state, chosenModel: action.model };
    case 'effort_chosen':
      return { ...state, chosenEffort: action.effort };
    case 'switch_undone':
      return { ...state, chosenModel: null, chosenEffort: null };
    case 'received':
      return receive(state, action.event);
  }
}
