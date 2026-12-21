import { HARNESS_NAME, type QueuedMessage, type ServerEvent, type ThreadAgent, type ThreadStatus } from '@cortex/protocol';

import type { ThreadRow } from '../db/schemas/thread.schema.ts';
import { toAgentProfile } from '../helpers/agent-instructions.helper.ts';
import { Emitter } from '../helpers/emitter.helper.ts';
import type { SendOptions } from '../helpers/thread-choice.helper.ts';
import { toThreadAgent } from '../helpers/thread-row.helper.ts';
import { logger } from '../logger.ts';
import type { Harness, HarnessEvent, HarnessSession, ResumeState } from '../models/harness.model.ts';
import type { ThreadRuntime } from '../models/thread-runtime.model.ts';
import type { LiveThreadService } from '../services/live-thread.service.ts';

/** Receives every event of the thread it is subscribed to. */
export type Subscriber = (event: ServerEvent) => void;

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

/**
 * The actor of one thread while the server runs it: its agent's session, which starts with the first message and stays up between
 * turns until it sits idle, the clients that follow it, and the messages that wait for a turn. It reads and saves only through
 * `LiveThreadService`, and tells its clients each event that comes back. It handles one input at a time: a client's message, or an
 * event of the session.
 */
export class LiveThreadActor {
  readonly #threadId: string;
  readonly #live: LiveThreadService;
  readonly #runtime: ThreadRuntime;
  readonly #subscribers = new Set<Subscriber>();
  readonly #statusChanges = new Emitter();
  readonly #idle = new Emitter();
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

  constructor(threadId: string, live: LiveThreadService, runtime: ThreadRuntime) {
    this.#threadId = threadId;
    this.#live = live;
    this.#runtime = runtime;
  }

  get threadId(): string {
    return this.#threadId;
  }

  /** Calls the listener each time the status may have changed, once what changed with it is saved. */
  onStatusChange(listener: () => void): void {
    this.#statusChanges.on(listener);
  }

  /** Calls the listener when the actor may have nothing left to do, so that its registry can let go of it: see `isIdle`. */
  onIdle(listener: () => void): void {
    this.#idle.on(listener);
  }

  /** The agent on a turn, when the thread is with another one by now. */
  get leavingAgent(): ThreadAgent | undefined {
    return this.#turn.phase === 'working' ? this.#turn.leavingAgent : undefined;
  }

  get isWorking(): boolean {
    return this.#turn.phase === 'working';
  }

  get status(): ThreadStatus {
    return this.#live.status(this.#threadId, this.isWorking);
  }

  /** Whether nothing is left that only the actor knows: no turn, no session, no message that waits and nobody who follows. */
  get isIdle(): boolean {
    return !this.isWorking && !this.#session && this.#queuedMessages.length === 0 && this.#subscribers.size === 0;
  }

  /** Sends the messages, turns and tool calls so far, whether the agent is working, its reply so far and the messages that wait, then every new event. */
  subscribe(subscriber: Subscriber): void {
    this.#subscribers.add(subscriber);
    subscriber({
      type: 'subscribed',
      threadId: this.#threadId,
      ...this.#live.history(this.#threadId),
      isWorking: this.isWorking,
      partialReply: this.#partialReply.trim() === '' ? null : this.#partialReply,
      queuedMessages: [...this.#queuedMessages]
    });
    if (this.#live.markSeen(this.#threadId)) {
      this.#statusChanges.emit();
    }
  }

  unsubscribe(subscriber: Subscriber): void {
    this.#subscribers.delete(subscriber);
    this.#idle.emit();
  }

  /**
   * Passes a message to the agent, or keeps it until the turn the agent is on has ended. `choice` is the agent the thread is to be
   * with: taken with its first message, and the message refused after if it names another. Throws `ConflictError`, which says why,
   * when it refuses the message. `commandId` goes with the message wherever it is told: a client knows its own by it.
   */
  send(content: string, { commandId = crypto.randomUUID(), ...choice }: SendOptions = {}): void {
    if (this.#live.choose(this.#threadId, choice, this.#runtime.harnesses)) {
      this.#statusChanges.emit();
    }
    const message = { content, commandId };
    if (this.#turn.phase === 'working') {
      this.#queuedMessages.push(message);
      this.#tell({ type: 'message_queued', threadId: this.#threadId, ...message });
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
    this.#tell({ type: 'thread_deleted', threadId: this.#threadId });
    this.#end();
  }

  /** Ends the agent's session, mid-turn if need be, and keeps what was said. */
  close(): void {
    this.#keepUnfinished();
    this.#end();
  }

  #end(): void {
    this.#turn = { phase: 'closed' };
    clearTimeout(this.#idleTimer);
    this.#session?.close();
    this.#subscribers.clear();
  }

  /** The session, on the thread's harness, started to continue the saved one when there is one of that harness. */
  #ensureSession(harness: Harness, thread: ThreadRow): HarnessSession {
    if (!this.#session) {
      const saved = this.#live.savedSession(this.#threadId);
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
    this.#idle.emit();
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
        this.#live.saveSession(this.#threadId, event.state.harness, event.state.data);
      }
    } else {
      this.#tell(this.#live.resetSession(this.#threadId, RESET_MESSAGE));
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
        this.#tell(this.#live.addMessage(this.#threadId, 'assistant', event.text));
        break;
      case 'tool_started':
      case 'tool_finished':
        this.#handleTool(event);
        break;
      case 'trouble':
        logger.warn({ threadId: this.#threadId, trouble: event.message }, 'agent is held up');
        this.#tell({ type: 'agent_trouble', threadId: this.#threadId, message: event.message });
        break;
      case 'turn_ended': {
        this.#endWork();
        this.#tell(this.#live.endTurn(this.#threadId, event.turn));
        this.#statusChanges.emit();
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
      this.#tell(this.#live.startTool(this.#threadId, { toolUseId, toolName, nativeToolName, toolInput }));
      return;
    }
    const isStopping = this.#turn.phase === 'working' && this.#turn.isStopping;
    if (!event.isError || !isStopping) {
      this.#tell(this.#live.finishTool(this.#threadId, event.toolUseId, event.isError));
    }
  }

  /** Sends a piece of the reply, once the reply has more than blank space: a blank one never becomes a message. */
  #addToReply(text: string): void {
    const wasShown = this.#partialReply.trim() !== '';
    this.#partialReply += text;
    if (this.#partialReply.trim() !== '') {
      this.#tell({ type: 'message_delta', threadId: this.#threadId, text: wasShown ? text : this.#partialReply });
    }
  }

  /** Saves the reply so far, and what waited for it: said all the same, though the agent will not finish the one or answer the other. */
  #keepUnfinished(): void {
    const reply = this.#partialReply;
    this.#partialReply = '';
    if (reply.trim() !== '') {
      this.#tell(this.#live.addMessage(this.#threadId, 'assistant', reply));
    }
    const unanswered = this.#queuedMessages.splice(0);
    for (const { content, commandId } of unanswered) {
      this.#tell(this.#live.addMessage(this.#threadId, 'user', content, commandId));
    }
  }

  /** Says a message, and has the agent answer it. */
  #startTurnWith({ content, commandId }: QueuedMessage): void {
    const isForgotten = this.#isForgotten();
    this.#tell(this.#live.addMessage(this.#threadId, 'user', content, commandId));
    this.#markWorking();
    const thread = this.#live.thread(this.#threadId);
    const harness = thread && this.#runtime.harnesses.get(thread.harness);
    if (!harness) {
      this.#fail(`This thread runs on ${thread ? HARNESS_NAME[thread.harness] : 'a harness'}, which is not set up on this server.`);
      return;
    }
    if (isForgotten) {
      this.#tell({ type: 'agent_reset', threadId: this.#threadId, message: RESET_MESSAGE });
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
    return !this.#session && !this.#live.savedSession(this.#threadId) && this.#live.hasMessages(this.#threadId);
  }

  #markWorking(): void {
    clearTimeout(this.#idleTimer);
    if (this.#turn.phase === 'idle') {
      this.#turn = { phase: 'working', isStopping: false, leavingAgent: undefined };
      this.#tell(this.#live.startTurn(this.#threadId));
      this.#statusChanges.emit();
    }
  }

  /** Ends the turn, seen by whoever follows the thread now. An agent that dies between turns has finished nothing. */
  #endWork(): void {
    const turn = this.#turn;
    if (turn.phase !== 'working') {
      return;
    }
    this.#live.finishWork(this.#threadId, this.#subscribers.size > 0);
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
    this.#tell({ type: 'agent_failed', threadId: this.#threadId, message });
    this.#statusChanges.emit();
  }

  #tell(event: ServerEvent): void {
    for (const subscriber of this.#subscribers) {
      subscriber(event);
    }
  }
}
