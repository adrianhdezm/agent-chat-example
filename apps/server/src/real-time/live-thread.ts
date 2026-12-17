import { isDeepStrictEqual } from 'node:util';

import type { ThreadAgent, ThreadStatus } from '@cortex/protocol';

import type { EnvironmentRow } from '../db/schemas/environment.schema.ts';
import type { ThreadRow } from '../db/schemas/thread.schema.ts';
import { hasUnseenEnd, toAgentProfile, toThreadAgent } from '../helpers/thread-row.helper.ts';
import { NO_TOKENS } from '../helpers/token-usage.helper.ts';
import { logger } from '../logger.ts';
import type { AgentEvent, AgentHarness, AgentSession, Place, ResumeState } from '../models/agent.model.ts';
import type { ThreadDaos, ThreadRuntime } from '../models/app-context.model.ts';
import { HARNESS_NAME, type ThreadChoice, chooseFor, refuseOther } from './thread-choice.ts';
import { ThreadFileTurn } from './thread-file-turn.ts';
import { placeOf } from './thread-place.ts';
import { ThreadPreparation } from './thread-preparation.ts';
import { type Subscriber, ThreadRecord } from './thread-record.ts';

/**
 * How long a session may sit between turns before it is closed; the next message continues it. Closing it ends what it left running,
 * such as a command in the background.
 */
export const IDLE_SESSION_MS = 30 * 60_000;

const RESET_MESSAGE = 'The agent could not pick up this thread where it left off. It goes on without what was said before.';

type SessionEvent = Extract<AgentEvent, { type: 'session_resumable' | 'session_reset' }>;
type TurnEvent = Exclude<AgentEvent, SessionEvent>;

/**
 * A thread while the server runs it: its agent's session, which starts with the first message and stays up between turns until it
 * sits idle, and the clients that follow it. What was said, the tools it used, what each turn took, whether a turn is under way or
 * unseen, and what continues the session, is saved through the DAOs.
 */
export class LiveThread {
  readonly #threadId: string;
  readonly #daos: ThreadDaos;
  readonly #runtime: ThreadRuntime;
  readonly #onStatusChange: () => void;
  readonly #fileTurn: ThreadFileTurn;
  readonly #record: ThreadRecord;
  #session: AgentSession | undefined;
  #idleTimer: NodeJS.Timeout | undefined;
  #isClosed = false;
  #isWorking = false;
  /** Whether the turn the agent is on was asked to stop. */
  #isStopping = false;
  /** The agent the session was started for. */
  #sessionAgent: ThreadAgent | undefined;
  /** Where it was started. */
  #sessionPlace: Place | undefined;
  /** Set while that agent ends its last turn: the thread is with another one by now, and the session closes after the turn. */
  #leavingAgent: ThreadAgent | undefined;
  /**
   * Messages that wait for the agent's turn to end, each then saved and given a turn of its own. The agent does not have them yet: it
   * would answer one within the turn it is on. Saved at once, they would come before the reply they wait for.
   */
  #queuedMessages: string[] = [];
  /** Set while the thread's working copy is made. */
  #preparation: ThreadPreparation | undefined;
  /** What was said and no agent has been given, as its files could not be made or it was stopped before: it gets it with the next message. */
  #undelivered: string[] = [];

  /** `onStatusChange` is called each time the status may have changed, once what changed with it is saved. */
  constructor(threadId: string, daos: ThreadDaos, runtime: ThreadRuntime, onStatusChange: () => void) {
    this.#threadId = threadId;
    this.#daos = daos;
    this.#record = new ThreadRecord(threadId, daos);
    this.#runtime = runtime;
    this.#onStatusChange = onStatusChange;
    this.#fileTurn = new ThreadFileTurn(threadId, daos.threadDao, runtime.workingCopyRegistry.turns, {
      onStart: () => {
        this.#deliver();
      },
      onWait: (ahead) => {
        this.#record.tell({ type: 'waiting_changed', threadId, waitingFor: [...ahead] });
      }
    });
  }

  /** The agent on a turn, when the thread is with another one by now. */
  get leavingAgent(): ThreadAgent | undefined {
    return this.#leavingAgent;
  }

  get status(): ThreadStatus {
    if (this.#isWorking) {
      return 'working';
    }
    return this.#hasUnseenEnd() ? 'finished' : 'waiting';
  }

  /** Sends the messages, turns and tool calls so far, whether the agent is working, its reply so far and the messages that wait, then every new event. */
  subscribe(subscriber: Subscriber): void {
    const threadId = this.#threadId;
    this.#record.follow(subscriber);
    subscriber({
      type: 'subscribed',
      threadId,
      ...this.#record.soFar,
      isWorking: this.#isWorking,
      isPreparing: this.#preparation !== undefined,
      waitingFor: [...this.#fileTurn.ahead],
      queuedMessages: [...this.#queuedMessages]
    });
    if (this.#hasUnseenEnd()) {
      this.#daos.threadDao.update({ id: threadId, lastSeenAt: new Date() });
      this.#onStatusChange();
    }
  }

  unsubscribe(subscriber: Subscriber): void {
    this.#record.leave(subscriber);
  }

  /**
   * Passes a message to the agent, or keeps it until the turn the agent is on has ended. `choice` is the agent the thread is to be
   * with, the environment it is to be in and the branch it is to start on: taken with its first message, and the message refused after if it names others. Says why
   * when it refuses the message.
   */
  send(content: string, choice: ThreadChoice = {}): string | undefined {
    const refusal = this.#choose(choice);
    if (refusal !== undefined) {
      return refusal;
    }
    if (this.#isWorking) {
      this.#queuedMessages.push(content);
      this.#record.tell({ type: 'message_queued', threadId: this.#threadId, content });
    } else {
      this.#startTurnWith(content);
    }
    return undefined;
  }

  /** Gives the thread what was chosen while nothing has been said in it; says why when it cannot, and then changes nothing. */
  #choose(choice: ThreadChoice): string | undefined {
    const thread = this.#daos.threadDao.get({ id: this.#threadId });
    if (!thread) {
      return undefined;
    }
    if (this.#record.hasMessages) {
      return refuseOther(thread, choice);
    }
    const chosen = chooseFor(thread, choice, { ...this.#daos, harnesses: this.#runtime.harnesses });
    if (typeof chosen === 'string') {
      return chosen;
    }
    if (Object.keys(chosen).length > 0) {
      const updated = this.#daos.threadDao.update({ id: this.#threadId, ...chosen });
      if (updated.agentId !== thread.agentId || updated.environmentId !== thread.environmentId) {
        this.#onStatusChange();
      }
    }
    return undefined;
  }

  /** Stops the turn the agent is on, if it still is; its `turn_ended` says so to everyone. */
  async stop(): Promise<void> {
    this.#preparation?.stop();
    if (this.#fileTurn.isWaiting) {
      this.#fileTurn.leave();
      this.#endUnbegun();
      return;
    }
    const session = this.#session;
    if (!session || !this.#isWorking) {
      return;
    }
    this.#isStopping = true;
    try {
      await session.interrupt();
    } catch (err) {
      // When the session has gone, whoever follows its events says so.
      if (this.#session === session && !this.#isClosed) {
        logger.error({ err, threadId: this.#threadId }, 'agent did not stop');
        this.#fail('The agent could not be stopped');
      }
    }
  }

  /** Has the next message start a session of its own, as the thread is with another agent by now. A turn under way ends first. */
  startAnew(): void {
    if (this.#isWorking) {
      this.#leavingAgent = this.#sessionAgent;
    } else {
      this.#closeSession();
    }
  }

  /** Tells whoever follows the thread that it was deleted, then ends its session. */
  closeAsDeleted(): void {
    this.#record.tell({ type: 'thread_deleted', threadId: this.#threadId });
    this.#end();
  }

  /** Ends the agent's session, mid-turn if need be, and keeps what was said. */
  close(): void {
    this.#keepUnfinished();
    this.#end();
  }

  #end(): void {
    this.#isClosed = true;
    clearTimeout(this.#idleTimer);
    this.#preparation?.stop();
    this.#session?.close();
    this.#fileTurn.leave();
    this.#record.leaveAll();
  }

  /**
   * The session, on the thread's harness, started to continue the saved one when there is one of that harness. Started again when its
   * environment has other variables or websites by now.
   */
  #ensureSession(harness: AgentHarness, thread: ThreadRow): AgentSession {
    const place = placeOf(thread, this.#environmentOf(thread), this.#runtime);
    if (!isDeepStrictEqual(place, this.#sessionPlace)) {
      this.#closeSession();
    }
    if (!this.#session) {
      const saved = this.#daos.threadSessionDao.get({ threadId: this.#threadId });
      const resumeFrom: ResumeState | undefined =
        saved?.harness === harness.id ? { harness: saved.harness, data: saved.resumeState } : undefined;
      this.#session = harness.start({ profile: toAgentProfile(thread, place), place, resumeFrom });
      this.#sessionPlace = place;
      this.#sessionAgent = toThreadAgent(thread);
      void this.#consumeEvents(this.#session);
    }
    return this.#session;
  }

  #environmentOf({ environmentId }: ThreadRow): EnvironmentRow | null {
    return environmentId === null ? null : this.#daos.environmentDao.get({ id: environmentId });
  }

  /** Closes the session on purpose, when it has sat idle, or another agent takes over. What continues it, if saved, is for the next message. */
  #closeSession(): void {
    const session = this.#session;
    this.#session = undefined;
    session?.close();
  }

  async #consumeEvents(session: AgentSession): Promise<void> {
    try {
      for await (const event of session.events) {
        // Its thread is deleted by now, or the session closed on purpose.
        if (this.#isClosed || this.#session !== session) {
          return;
        }
        if (event.type === 'session_resumable' || event.type === 'session_reset') {
          this.#handleSession(event);
        } else {
          this.#handle(event);
        }
      }
    } catch (err) {
      if (!this.#isClosed && this.#session === session) {
        logger.error({ err, threadId: this.#threadId }, 'agent failed');
      }
    }
    // Closed on purpose, with the thread or while idle.
    if (this.#isClosed || this.#session !== session) {
      return;
    }
    this.#session = undefined;
    this.#keepUnfinished();
    // The SDK's own message is for the log: it carries the process's raw stderr.
    this.#fail('The agent stopped unexpectedly. Your next message starts it again.');
  }

  /** What continues the session, which no turn is about. */
  #handleSession(event: SessionEvent): void {
    const threadId = this.#threadId;
    if (event.type === 'session_resumable') {
      // What continues the agent before is not for the one after.
      if (!this.#leavingAgent) {
        const { harness, data } = event.state;
        this.#daos.threadSessionDao.save({ threadId, harness, resumeState: data });
      }
    } else {
      this.#daos.threadSessionDao.delete({ threadId });
      this.#record.tell({ type: 'agent_reset', threadId, message: RESET_MESSAGE });
    }
  }

  #handle(event: TurnEvent): void {
    // Also a turn the agent started unasked; its `turn_started` normally comes first, but nothing promises it.
    if (event.type !== 'turn_ended' && !this.#isWorking) {
      this.#markWorking();
      this.#fileTurn.enter();
    }
    if (event.type !== 'text_delta') {
      this.#record.dropReply();
    }
    switch (event.type) {
      case 'turn_started':
        break;
      case 'text_delta':
        this.#record.addToReply(event.text);
        break;
      case 'text':
        this.#record.addMessage('assistant', event.text);
        break;
      case 'tool_started':
      case 'tool_finished':
        this.#record.addTool(event, this.#isStopping);
        break;
      case 'turn_ended': {
        // One that its agent began unasked, while a message waits for the files: that one still has to have its turn.
        const isHeldBack = this.#fileTurn.isWaiting;
        this.#endWork();
        this.#record.addTurn(event.turn);
        this.#onStatusChange();
        void this.#refreshBranch();
        this.#goOn(isHeldBack);
        break;
      }
    }
  }

  /** Starts the turn that comes after one that has ended, if any. */
  #goOn(isHeldBack: boolean): void {
    if (isHeldBack) {
      this.#markWorking();
      this.#takeTurn();
      return;
    }
    const next = this.#queuedMessages.shift();
    if (next !== undefined) {
      this.#startTurnWith(next);
    }
  }

  /** Reads which branch the agent left its working copy on, and tells when it is another. */
  async #refreshBranch(): Promise<void> {
    const workingCopyId = this.#daos.threadDao.get({ id: this.#threadId })?.workingCopyId;
    if (workingCopyId && (await this.#runtime.workingCopyRegistry.refreshBranch(workingCopyId))) {
      this.#onStatusChange();
    }
  }

  /** Saves the reply so far, and what waited for it: said all the same, though the agent will not finish the one or answer the other. */
  #keepUnfinished(): void {
    this.#record.keepReply();
    const unanswered = this.#queuedMessages.splice(0);
    for (const content of unanswered) {
      this.#record.addMessage('user', content);
    }
  }

  /** Says a message, and has the agent answer it. */
  #startTurnWith(content: string): void {
    const isForgotten = this.#isForgotten();
    this.#record.addMessage('user', content);
    this.#markWorking();
    const thread = this.#daos.threadDao.get({ id: this.#threadId });
    const harness = thread && this.#runtime.harnesses.get(thread.harness);
    if (!harness) {
      this.#fail(`This thread runs on ${thread ? HARNESS_NAME[thread.harness] : 'a harness'}, which is not set up on this server.`);
      return;
    }
    if (isForgotten) {
      this.#record.tell({ type: 'agent_reset', threadId: this.#threadId, message: RESET_MESSAGE });
    }
    this.#undelivered.push(content);
    const environment = this.#environmentOf(thread);
    if (environment && environment.repositories.length > 0 && thread.workingCopyId === null && !this.#join(environment, thread)) {
      void this.#prepare(environment, thread);
    } else {
      this.#takeTurn();
    }
  }

  /** Shares the files of the threads that are on the branch this one starts on. Whether there are any. */
  #join(environment: EnvironmentRow, { startBranch }: ThreadRow): boolean {
    const workingCopyId = startBranch === null ? null : this.#runtime.workingCopyRegistry.findOn(environment.id, startBranch);
    if (workingCopyId !== null) {
      this.#daos.threadDao.update({ id: this.#threadId, workingCopyId });
      this.#onStatusChange();
    }
    return workingCopyId !== null;
  }

  /** Has the agent go on, once no other one is in its way: those in the same files take turns. */
  #takeTurn(): void {
    if (this.#fileTurn.take()) {
      this.#deliver();
    }
  }

  /** Gives the agent what it has not been given yet, in a session started for it when there is none. */
  #deliver(): void {
    try {
      const thread = this.#daos.threadDao.get({ id: this.#threadId });
      const harness = thread && this.#runtime.harnesses.get(thread.harness);
      if (!harness) {
        throw new Error('the thread or its harness is gone');
      }
      const session = this.#ensureSession(harness, thread);
      session.prompt(this.#undelivered.splice(0).join('\n\n'));
    } catch (err) {
      logger.error({ err, threadId: this.#threadId }, 'agent did not start');
      this.#fail('The agent could not be started');
    }
  }

  /** Makes the thread's working copy, then has the agent start in it. When that cannot be, the next message tries again. */
  async #prepare(environment: EnvironmentRow, { startBranch }: ThreadRow): Promise<void> {
    const threadId = this.#threadId;
    this.#preparation = new ThreadPreparation(this.#runtime.workingCopyRegistry);
    this.#record.tell({ type: 'preparing_started', threadId });
    const outcome = await this.#preparation.run(environment, startBranch);
    this.#preparation = undefined;
    if (this.#isClosed) {
      return;
    }
    this.#record.tell({ type: 'preparing_ended', threadId });
    if (outcome.type === 'ready') {
      this.#daos.threadDao.update({ id: threadId, workingCopyId: outcome.workingCopyId });
      this.#onStatusChange();
      this.#takeTurn();
    } else if (outcome.type === 'stopped') {
      this.#endUnbegun();
    } else {
      this.#keepUnfinished();
      this.#fail(`${outcome.reason}\n\nYour next message tries again.`);
    }
  }

  /** Ends as stopped a turn that the agent was never given. The next message goes to it with this one. */
  #endUnbegun(): void {
    this.#handle({ type: 'turn_ended', turn: { outcome: 'stopped', durationMs: 0, ...NO_TOKENS } });
  }

  /** Whether something was said that the agent of the next turn does not know: no session has it, and none can be continued. */
  #isForgotten(): boolean {
    const threadId = this.#threadId;
    const isUndelivered = this.#undelivered.length > 0;
    return !this.#session && !isUndelivered && !this.#daos.threadSessionDao.get({ threadId }) && this.#record.hasMessages;
  }

  #markWorking(): void {
    clearTimeout(this.#idleTimer);
    if (!this.#isWorking) {
      this.#isWorking = true;
      // So that a turn the server is stopped in is known for one when it starts again.
      this.#daos.threadDao.update({ id: this.#threadId, activeTurnStartedAt: new Date() });
      this.#record.tell({ type: 'turn_started', threadId: this.#threadId });
      this.#onStatusChange();
    }
  }

  #hasUnseenEnd(): boolean {
    const thread = this.#daos.threadDao.get({ id: this.#threadId });
    return thread !== null && hasUnseenEnd(thread);
  }

  /** Ends the turn, seen by whoever follows the thread now. An agent that dies between turns has finished nothing. */
  #endWork(): void {
    if (this.#isWorking) {
      const now = new Date();
      const seen = this.#record.isFollowed ? { lastSeenAt: now } : {};
      this.#daos.threadDao.update({ id: this.#threadId, lastFinishedAt: now, activeTurnStartedAt: null, ...seen });
    }
    this.#isWorking = false;
    this.#isStopping = false;
    this.#fileTurn.leave();
    if (this.#leavingAgent) {
      this.#leavingAgent = undefined;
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
    this.#record.dropReply();
    this.#record.tell({ type: 'agent_failed', threadId: this.#threadId, message });
    this.#onStatusChange();
  }
}
