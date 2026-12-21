import { HARNESS_NAME, type QueuedMessage, type ThreadAgent, type ThreadStatus } from '@cortex/protocol';

import type { ThreadRow } from '../db/schemas/thread.schema.ts';
import { toAgentProfile } from '../helpers/agent-instructions.helper.ts';
import { type SendOptions, type ThreadChoice, chooseFor, refuseOther } from '../helpers/thread-choice.helper.ts';
import { toThreadAgent } from '../helpers/thread-row.helper.ts';
import { logger } from '../logger.ts';
import type { ThreadDaos, ThreadRuntime } from '../models/app-context.model.ts';
import { ConflictError } from '../models/conflict-error.model.ts';
import type { Harness, HarnessEvent, HarnessSession, ResumeState } from '../models/harness.model.ts';
import { LiveThreadJournal, type Subscriber } from './live-thread.journal.ts';

export type { Subscriber } from './live-thread.journal.ts';

/**
 * How long a session may sit between turns before it is closed; the next message continues it. Closing it ends what it left running,
 * such as a command in the background.
 */
export const IDLE_SESSION_MS = 30 * 60_000;

const RESET_MESSAGE = 'The agent could not pick up this thread where it left off. It goes on without what was said before.';

type SessionEvent = Extract<HarnessEvent, { type: 'session_resumable' | 'session_reset' }>;
type TurnEvent = Exclude<HarnessEvent, SessionEvent>;
type ToolEvent = Extract<HarnessEvent, { type: 'tool_started' | 'tool_finished' }>;

/**
 * Where the thread is in its agent's turns. `working` holds whether the turn was asked to stop, and the agent that ends it when the
 * thread is with another one by now: the session then closes after the turn. `closed` is for good, as the thread was deleted or the
 * server stops.
 */
type TurnState =
  | { readonly phase: 'idle' }
  | { readonly phase: 'working'; readonly isStopping: boolean; readonly leavingAgent: ThreadAgent | undefined }
  | { readonly phase: 'closed' };

const IDLE: TurnState = { phase: 'idle' };

/** What the registry is told of a live thread. */
export interface LiveThreadHooks {
  /** Called each time the status may have changed, once what changed with it is saved. */
  readonly onStatusChange: () => void;
  /** Called when the actor may have nothing left to do, so that its registry can let go of it: see `isIdle`. */
  readonly onIdle?: () => void;
}

/**
 * The actor of one thread while the server runs it: its agent's session, which starts with the first message and stays up between
 * turns until it sits idle, the clients that follow it, and the messages that wait for a turn. What it does is saved and told through
 * its journal. It handles one input at a time: a client's message, or an event of the session.
 */
export class LiveThread {
  readonly #threadId: string;
  readonly #journal: LiveThreadJournal;
  readonly #daos: ThreadDaos;
  readonly #runtime: ThreadRuntime;
  readonly #onStatusChange: () => void;
  readonly #onIdle: () => void;
  #turn: TurnState = IDLE;
  #session: HarnessSession | undefined;
  #idleTimer: NodeJS.Timeout | undefined;
  /** The agent the session was started for. */
  #sessionAgent: ThreadAgent | undefined;
  /** What the agent has written so far of the reply it is writing, empty between replies. */
  #partialReply = '';
  /**
   * Messages that wait for the agent's turn to end, each then saved and given a turn of its own. The agent does not have them yet: it
   * would answer one within the turn it is on. Saved at once, they would come before the reply they wait for.
   */
  #queuedMessages: QueuedMessage[] = [];

  constructor(threadId: string, daos: ThreadDaos, runtime: ThreadRuntime, { onStatusChange, onIdle = () => undefined }: LiveThreadHooks) {
    this.#threadId = threadId;
    this.#journal = new LiveThreadJournal(threadId, daos);
    this.#daos = daos;
    this.#runtime = runtime;
    this.#onStatusChange = onStatusChange;
    this.#onIdle = onIdle;
  }

  /** The agent on a turn, when the thread is with another one by now. */
  get leavingAgent(): ThreadAgent | undefined {
    return this.#turn.phase === 'working' ? this.#turn.leavingAgent : undefined;
  }

  get status(): ThreadStatus {
    if (this.#turn.phase === 'working') {
      return 'working';
    }
    return this.#journal.hasUnseenEnd() ? 'finished' : 'waiting';
  }

  /** Whether nothing is left that only the actor knows: no turn, no session, no message that waits and nobody who follows. */
  get isIdle(): boolean {
    return this.#turn.phase !== 'working' && !this.#session && this.#queuedMessages.length === 0 && !this.#journal.hasSubscribers;
  }

  /** Sends the messages, turns and tool calls so far, whether the agent is working, its reply so far and the messages that wait, then every new event. */
  subscribe(subscriber: Subscriber): void {
    this.#journal.subscribe(subscriber, {
      isWorking: this.#turn.phase === 'working',
      partialReply: this.#partialReply.trim() === '' ? null : this.#partialReply,
      queuedMessages: [...this.#queuedMessages]
    });
    if (this.#journal.hasUnseenEnd()) {
      this.#journal.markSeen();
      this.#onStatusChange();
    }
  }

  unsubscribe(subscriber: Subscriber): void {
    this.#journal.unsubscribe(subscriber);
    this.#onIdle();
  }

  /**
   * Passes a message to the agent, or keeps it until the turn the agent is on has ended. `choice` is the agent the thread is to be
   * with: taken with its first message, and the message refused after if it names another. Throws `ConflictError`, which says why,
   * when it refuses the message. `commandId` goes with the message wherever it is told: a client knows its own by it.
   */
  send(content: string, { commandId = crypto.randomUUID(), ...choice }: SendOptions = {}): void {
    const refusal = this.#choose(choice);
    if (refusal !== undefined) {
      throw new ConflictError(refusal);
    }
    const message = { content, commandId };
    if (this.#turn.phase === 'working') {
      this.#queuedMessages.push(message);
      this.#journal.tell({ type: 'message_queued', threadId: this.#threadId, ...message });
    } else {
      this.#startTurnWith(message);
    }
  }

  /** Stops the turn the agent is on, if it still is; its `turn_ended` says so to everyone. */
  async stop(): Promise<void> {
    const session = this.#session;
    if (!session || this.#turn.phase !== 'working') {
      return;
    }
    this.#turn = { ...this.#turn, isStopping: true };
    try {
      await session.interrupt();
    } catch (err) {
      // When the session has gone, whoever follows its events says so.
      if (!this.#isLeft(session)) {
        logger.error({ err, threadId: this.#threadId }, 'agent did not stop');
        this.#fail('The agent could not be stopped');
      }
    }
  }

  /** Has the next message start a session of its own, as the thread is with another agent by now. A turn under way ends first. */
  startAnew(): void {
    if (this.#turn.phase === 'working') {
      this.#turn = { ...this.#turn, leavingAgent: this.#sessionAgent };
    } else {
      this.#closeSession();
    }
  }

  /** Tells whoever follows the thread that it was deleted, then ends its session. */
  closeAsDeleted(): void {
    this.#journal.tell({ type: 'thread_deleted', threadId: this.#threadId });
    this.#end();
  }

  /** Ends the agent's session, mid-turn if need be, and keeps what was said. */
  close(): void {
    this.#keepUnfinished();
    this.#end();
  }

  /** Gives the thread what was chosen while nothing has been said in it; says why when it cannot, and then changes nothing. */
  #choose(choice: ThreadChoice): string | undefined {
    const thread = this.#journal.thread();
    if (!thread) {
      return undefined;
    }
    if (this.#journal.hasMessages()) {
      return refuseOther(thread, choice);
    }
    const chosen = chooseFor(thread, choice, { ...this.#daos, harnesses: this.#runtime.harnesses });
    if (typeof chosen === 'string') {
      return chosen;
    }
    if (Object.keys(chosen).length > 0) {
      this.#journal.choose(chosen);
      this.#onStatusChange();
    }
    return undefined;
  }

  #end(): void {
    this.#turn = { phase: 'closed' };
    clearTimeout(this.#idleTimer);
    this.#session?.close();
    this.#journal.unsubscribeAll();
  }

  /** The session, on the thread's harness, started to continue the saved one when there is one of that harness. */
  #ensureSession(harness: Harness, thread: ThreadRow): HarnessSession {
    if (!this.#session) {
      const saved = this.#journal.savedSession();
      const resumeFrom: ResumeState | undefined =
        saved?.harness === harness.id ? { harness: saved.harness, data: saved.resumeState } : undefined;
      const cwd = this.#runtime.workspace.open(this.#threadId);
      this.#session = harness.start({ profile: toAgentProfile(thread), cwd, resumeFrom });
      this.#sessionAgent = toThreadAgent(thread);
      void this.#consumeEvents(this.#session);
    }
    return this.#session;
  }

  /** Closes the session on purpose, when it has sat idle, or another agent takes over. What continues it, if saved, is for the next message. */
  #closeSession(): void {
    const session = this.#session;
    this.#session = undefined;
    session?.close();
    this.#onIdle();
  }

  /** Whether the session is no longer the one the actor runs: closed on purpose, or with the thread. */
  #isLeft(session: HarnessSession): boolean {
    return this.#turn.phase === 'closed' || this.#session !== session;
  }

  async #consumeEvents(session: HarnessSession): Promise<void> {
    try {
      for await (const event of session.events) {
        if (this.#isLeft(session)) {
          return;
        }
        if (event.type === 'session_resumable' || event.type === 'session_reset') {
          this.#handleSession(event);
        } else {
          this.#handle(event);
        }
      }
    } catch (err) {
      if (!this.#isLeft(session)) {
        logger.error({ err, threadId: this.#threadId }, 'agent failed');
      }
    }
    if (this.#isLeft(session)) {
      return;
    }
    this.#session = undefined;
    this.#keepUnfinished();
    // The SDK's own message is for the log: it carries the process's raw stderr.
    this.#fail('The agent stopped unexpectedly. Your next message starts it again.');
  }

  /** What continues the session, which no turn is about. */
  #handleSession(event: SessionEvent): void {
    if (event.type === 'session_resumable') {
      // What continues the agent before is not for the one after.
      if (!this.leavingAgent) {
        this.#journal.saveSession(event.state.harness, event.state.data);
      }
    } else {
      this.#journal.resetSession(RESET_MESSAGE);
    }
  }

  #handle(event: TurnEvent): void {
    // Also a turn the agent started unasked; its `turn_started` normally comes first, but nothing promises it. A tool that finishes
    // begins none: it can have run on after its turn, and no `turn_ended` would follow.
    if (event.type !== 'turn_ended' && event.type !== 'tool_finished') {
      this.#markWorking();
    }
    if (event.type !== 'text_delta' && event.type !== 'trouble') {
      this.#partialReply = '';
    }
    switch (event.type) {
      case 'turn_started':
        break;
      case 'text_delta':
        this.#addToReply(event.text);
        break;
      case 'text':
        this.#journal.addMessage('assistant', event.text);
        break;
      case 'tool_started':
      case 'tool_finished':
        this.#handleTool(event);
        break;
      case 'trouble':
        logger.warn({ threadId: this.#threadId, trouble: event.message }, 'agent is held up');
        this.#journal.tell({ type: 'agent_trouble', threadId: this.#threadId, message: event.message });
        break;
      case 'turn_ended': {
        this.#endWork();
        this.#journal.endTurn(event.turn);
        this.#onStatusChange();
        const next = this.#queuedMessages.shift();
        if (next !== undefined) {
          this.#startTurnWith(next);
        }
        break;
      }
    }
  }

  /** The agent counts a tool that was stopped as failed, but it was cut short: it never finished, and stays running. */
  #handleTool(event: ToolEvent): void {
    if (event.type === 'tool_started') {
      const { toolUseId, toolName, nativeToolName, toolInput } = event;
      this.#journal.startTool({ toolUseId, toolName, nativeToolName, toolInput });
      return;
    }
    const isStopping = this.#turn.phase === 'working' && this.#turn.isStopping;
    if (!event.isError || !isStopping) {
      this.#journal.finishTool(event.toolUseId, event.isError);
    }
  }

  /** Sends a piece of the reply, once the reply has more than blank space: a blank one never becomes a message. */
  #addToReply(text: string): void {
    const wasShown = this.#partialReply.trim() !== '';
    this.#partialReply += text;
    if (this.#partialReply.trim() !== '') {
      this.#journal.tell({ type: 'message_delta', threadId: this.#threadId, text: wasShown ? text : this.#partialReply });
    }
  }

  /** Saves the reply so far, and what waited for it: said all the same, though the agent will not finish the one or answer the other. */
  #keepUnfinished(): void {
    const reply = this.#partialReply;
    this.#partialReply = '';
    if (reply.trim() !== '') {
      this.#journal.addMessage('assistant', reply);
    }
    const unanswered = this.#queuedMessages.splice(0);
    for (const { content, commandId } of unanswered) {
      this.#journal.addMessage('user', content, commandId);
    }
  }

  /** Says a message, and has the agent answer it. */
  #startTurnWith({ content, commandId }: QueuedMessage): void {
    const isForgotten = this.#isForgotten();
    this.#journal.addMessage('user', content, commandId);
    this.#markWorking();
    const thread = this.#journal.thread();
    const harness = thread && this.#runtime.harnesses.get(thread.harness);
    if (!harness) {
      this.#fail(`This thread runs on ${thread ? HARNESS_NAME[thread.harness] : 'a harness'}, which is not set up on this server.`);
      return;
    }
    if (isForgotten) {
      this.#journal.tell({ type: 'agent_reset', threadId: this.#threadId, message: RESET_MESSAGE });
    }
    try {
      this.#ensureSession(harness, thread).prompt(content);
    } catch (err) {
      logger.error({ err, threadId: this.#threadId }, 'agent did not start');
      this.#fail('The agent could not be started');
    }
  }

  /** Whether something was said that the agent of the next turn does not know: no session has it, and none can be continued. */
  #isForgotten(): boolean {
    return !this.#session && !this.#journal.savedSession() && this.#journal.hasMessages();
  }

  #markWorking(): void {
    clearTimeout(this.#idleTimer);
    if (this.#turn.phase === 'idle') {
      this.#turn = { phase: 'working', isStopping: false, leavingAgent: undefined };
      this.#journal.startTurn();
      this.#onStatusChange();
    }
  }

  /** Ends the turn, seen by whoever follows the thread now. An agent that dies between turns has finished nothing. */
  #endWork(): void {
    const turn = this.#turn;
    if (turn.phase !== 'working') {
      return;
    }
    this.#journal.finishWork();
    this.#turn = IDLE;
    if (turn.leavingAgent) {
      this.#closeSession();
    }
    if (this.#session) {
      clearTimeout(this.#idleTimer);
      this.#idleTimer = setTimeout(() => {
        this.#closeSession();
      }, IDLE_SESSION_MS);
    }
  }

  #fail(message: string): void {
    this.#endWork();
    this.#partialReply = '';
    this.#journal.tell({ type: 'agent_failed', threadId: this.#threadId, message });
    this.#onStatusChange();
  }
}
