import type { HarnessId, ServerEvent, ThreadAgent, ThreadMessage, ThreadStatus } from '@cortex/protocol';

import type { ThreadRow } from '../db/schemas/thread.schema.ts';
import { toThreadAgentColumns } from '../helpers/agent-row.helper.ts';
import { toThreadEnvironmentColumns } from '../helpers/environment-row.helper.ts';
import { hasUnseenEnd, toThreadAgent, toThreadMessage, toThreadToolCall, toThreadTurn } from '../helpers/thread-row.helper.ts';
import { logger } from '../logger.ts';
import type { AgentEvent, AgentHarness, AgentSession, Place, ResumeState } from '../models/agent.model.ts';
import type { ThreadDaos } from '../models/app-context.model.ts';
import { AGENT_INSTRUCTIONS } from '../models/instructions.model.ts';
import type { Workspace } from '../models/workspace.model.ts';

const TITLE_LENGTH = 50;

/**
 * How long a session may sit between turns before it is closed; the next message continues it. Closing it ends what it left running,
 * such as a command in the background.
 */
export const IDLE_SESSION_MS = 30 * 60_000;

const HARNESS_NAME: Record<HarnessId, string> = { claude: 'Claude', codex: 'Codex' };

const RESET_MESSAGE = 'The agent could not pick up this thread where it left off. It goes on without what was said before.';

function titleFrom(content: string): string {
  return content.length > TITLE_LENGTH ? `${content.slice(0, TITLE_LENGTH)}...` : content;
}

type SessionEvent = Extract<AgentEvent, { type: 'session_resumable' | 'session_reset' }>;
type TurnEvent = Exclude<AgentEvent, SessionEvent>;
type ToolEvent = Extract<AgentEvent, { type: 'tool_started' | 'tool_finished' }>;

/** What a thread's first message can choose. */
export interface ThreadChoice {
  readonly agentId?: string | undefined;
  readonly environmentId?: string | undefined;
}

/** What a thread runs on: the harnesses this server can run, of which it takes that of its agent, and the environments' folders. */
export interface ThreadRuntime {
  readonly harnesses: ReadonlyMap<HarnessId, AgentHarness>;
  readonly workspace: Workspace;
}

/** Receives every event of the thread it is subscribed to. */
export type Subscriber = (event: ServerEvent) => void;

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
  readonly #subscribers = new Set<Subscriber>();
  #session: AgentSession | undefined;
  #idleTimer: NodeJS.Timeout | undefined;
  #isClosed = false;
  #isWorking = false;
  /** Whether the turn the agent is on was asked to stop. */
  #isStopping = false;
  /** The agent the session was started for. */
  #sessionAgent: ThreadAgent | undefined;
  /** Set while that agent ends its last turn: the thread is with another one by now, and the session closes after the turn. */
  #leavingAgent: ThreadAgent | undefined;
  /** What the agent has written so far of the reply it is writing, empty between replies. */
  #partialReply = '';
  /**
   * Messages that wait for the agent's turn to end, each then saved and given a turn of its own. The agent does not have them yet: it
   * would answer one within the turn it is on. Saved at once, they would come before the reply they wait for.
   */
  #queuedMessages: string[] = [];

  /** `onStatusChange` is called each time the status may have changed, once what changed with it is saved. */
  constructor(threadId: string, daos: ThreadDaos, runtime: ThreadRuntime, onStatusChange: () => void) {
    this.#threadId = threadId;
    this.#daos = daos;
    this.#runtime = runtime;
    this.#onStatusChange = onStatusChange;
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
    this.#subscribers.add(subscriber);
    subscriber({
      type: 'subscribed',
      threadId,
      messages: this.#daos.threadMessageDao.listByThread({ threadId }).map(toThreadMessage),
      turns: this.#daos.threadTurnDao.listByThread({ threadId }).map(toThreadTurn),
      toolCalls: this.#daos.threadToolCallDao.listByThread({ threadId }).map(toThreadToolCall),
      isWorking: this.#isWorking,
      partialReply: this.#partialReply.trim() === '' ? null : this.#partialReply,
      queuedMessages: [...this.#queuedMessages]
    });
    if (this.#hasUnseenEnd()) {
      this.#daos.threadDao.update({ id: threadId, lastSeenAt: new Date() });
      this.#onStatusChange();
    }
  }

  unsubscribe(subscriber: Subscriber): void {
    this.#subscribers.delete(subscriber);
  }

  /**
   * Passes a message to the agent, or keeps it until the turn the agent is on has ended. `choice` is the agent the thread is to be
   * with and the environment it is to be in: taken with its first message, and the message refused after if it names others. Says why
   * when it refuses the message.
   */
  send(content: string, choice: ThreadChoice = {}): string | undefined {
    const refusal = this.#choose(choice);
    if (refusal !== undefined) {
      return refusal;
    }
    if (this.#isWorking) {
      this.#queuedMessages.push(content);
      this.#broadcast({ type: 'message_queued', threadId: this.#threadId, content });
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
    if (this.#hasMessages()) {
      return this.#refuseOther(thread, choice);
    }
    const agent = this.#chooseAgent(choice.agentId ?? thread.agentId, thread);
    if (typeof agent === 'string') {
      return agent;
    }
    const environment = this.#chooseEnvironment(choice.environmentId ?? thread.environmentId);
    if (typeof environment === 'string') {
      return environment;
    }
    const chosen = { ...agent, ...environment };
    if (Object.keys(chosen).length > 0) {
      const updated = this.#daos.threadDao.update({ id: this.#threadId, ...chosen });
      if (updated.agentId !== thread.agentId || updated.environmentId !== thread.environmentId) {
        this.#onStatusChange();
      }
    }
    return undefined;
  }

  /** Why a message cannot choose, once something has been said: it names another agent or environment than the thread has. */
  #refuseOther(thread: ThreadRow, { agentId, environmentId }: ThreadChoice): string | undefined {
    if (agentId !== undefined && agentId !== thread.agentId) {
      return `This thread is with ${thread.agentName}, which cannot change once something has been said in it.`;
    }
    if (environmentId !== undefined && environmentId !== thread.environmentId) {
      return `This thread is in ${thread.environmentName ?? 'the workspace'}, which cannot change once something has been said in it.`;
    }
    return undefined;
  }

  /** What the thread is to keep of the agent, or why it cannot be with it. The one it has already is as it was copied. */
  #chooseAgent(agentId: string, thread: ThreadRow): Partial<ReturnType<typeof toThreadAgentColumns>> | string {
    if (agentId === thread.agentId) {
      return {};
    }
    const agent = this.#daos.agentDao.get({ id: agentId });
    if (!agent) {
      return 'That agent is gone. Pick another one.';
    }
    return this.#runtime.harnesses.has(agent.harness)
      ? toThreadAgentColumns(agent)
      : `${HARNESS_NAME[agent.harness]} is not set up on this server.`;
  }

  /** What the thread is to keep of the environment, as it is now, or why it cannot be in it. */
  #chooseEnvironment(environmentId: string | null): Partial<ReturnType<typeof toThreadEnvironmentColumns>> | string {
    if (environmentId === null) {
      return {};
    }
    const environment = this.#daos.environmentDao.get({ id: environmentId });
    if (!environment) {
      return 'That environment is gone. Pick another one.';
    }
    return environment.archivedAt === null
      ? toThreadEnvironmentColumns(environment)
      : `${environment.name} is archived. Pick another environment.`;
  }

  #hasMessages(): boolean {
    return this.#daos.threadMessageDao.hasAny({ threadId: this.#threadId });
  }

  /** Stops the turn the agent is on, if it still is; its `turn_ended` says so to everyone. */
  async stop(): Promise<void> {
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
    this.#broadcast({ type: 'thread_deleted', threadId: this.#threadId });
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
    this.#session?.close();
    this.#subscribers.clear();
  }

  /** The session, on the thread's harness, started to continue the saved one when there is one of that harness. */
  #ensureSession(harness: AgentHarness, thread: ThreadRow): AgentSession {
    if (!this.#session) {
      const instructions = [thread.instructions || AGENT_INSTRUCTIONS, thread.environmentText].filter((text) => text !== '').join('\n\n');
      const profile = { model: thread.model, instructions };
      const saved = this.#daos.threadSessionDao.get({ threadId: this.#threadId });
      const resumeFrom: ResumeState | undefined =
        saved?.harness === harness.id ? { harness: saved.harness, data: saved.resumeState } : undefined;
      this.#session = harness.start({ profile, place: this.#placeOf(thread), resumeFrom });
      this.#sessionAgent = toThreadAgent(thread);
      void this.#consumeEvents(this.#session);
    }
    return this.#session;
  }

  /** Where the agent of the thread works, with the environment's variables as they are now. */
  #placeOf({ environmentId }: ThreadRow): Place {
    const environment = environmentId === null ? null : this.#daos.environmentDao.get({ id: environmentId });
    return {
      cwd: this.#runtime.workspace.open(environment?.folder ?? null),
      variables: Object.fromEntries(environment?.variables.map(({ name, value }) => [name, value]) ?? [])
    };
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
      this.#broadcast({ type: 'agent_reset', threadId, message: RESET_MESSAGE });
    }
  }

  #handle(event: TurnEvent): void {
    const threadId = this.#threadId;
    // Also a turn the agent started unasked; its `turn_started` normally comes first, but nothing promises it.
    if (event.type !== 'turn_ended') {
      this.#markWorking();
    }
    if (event.type !== 'text_delta') {
      this.#partialReply = '';
    }
    switch (event.type) {
      case 'turn_started':
        break;
      case 'text_delta':
        this.#addToReply(event.text);
        break;
      case 'text':
        this.#addMessage('assistant', event.text);
        break;
      case 'tool_started':
      case 'tool_finished':
        this.#handleTool(event);
        break;
      case 'turn_ended': {
        this.#endWork();
        this.#daos.threadTurnDao.create({ threadId, ...event.turn });
        this.#broadcast({ type: 'turn_ended', threadId, ...event.turn });
        this.#onStatusChange();
        const next = this.#queuedMessages.shift();
        if (next !== undefined) {
          this.#startTurnWith(next);
        }
        break;
      }
    }
  }

  /** Saves and tells what a tool is at. The agent counts one that was stopped as failed, but it was cut short: it never finished. */
  #handleTool(event: ToolEvent): void {
    const threadId = this.#threadId;
    if (event.type === 'tool_started') {
      const { toolUseId, toolName, nativeToolName, toolInput } = event;
      this.#daos.threadToolCallDao.create({ threadId, toolUseId, toolName, nativeToolName, toolInput });
      this.#broadcast({ type: 'tool_started', threadId, toolUseId, toolName, nativeToolName, toolInput });
    } else if (!event.isError || !this.#isStopping) {
      const { toolUseId, isError } = event;
      this.#daos.threadToolCallDao.finish({ threadId, toolUseId, isError });
      this.#broadcast({ type: 'tool_finished', threadId, toolUseId, isError });
    }
  }

  /** Sends a piece of the reply, once the reply has more than blank space: a blank one never becomes a message. */
  #addToReply(text: string): void {
    const wasShown = this.#partialReply.trim() !== '';
    this.#partialReply += text;
    if (this.#partialReply.trim() !== '') {
      this.#broadcast({ type: 'message_delta', threadId: this.#threadId, text: wasShown ? text : this.#partialReply });
    }
  }

  /** Saves the reply so far, and what waited for it: said all the same, though the agent will not finish the one or answer the other. */
  #keepUnfinished(): void {
    const reply = this.#partialReply;
    this.#partialReply = '';
    if (reply.trim() !== '') {
      this.#addMessage('assistant', reply);
    }
    const unanswered = this.#queuedMessages.splice(0);
    for (const content of unanswered) {
      this.#addMessage('user', content);
    }
  }

  /** Says a message, and has the agent answer it. */
  #startTurnWith(content: string): void {
    const isForgotten = this.#isForgotten();
    this.#addMessage('user', content);
    this.#markWorking();
    const thread = this.#daos.threadDao.get({ id: this.#threadId });
    const harness = thread && this.#runtime.harnesses.get(thread.harness);
    if (!harness) {
      this.#fail(`This thread runs on ${thread ? HARNESS_NAME[thread.harness] : 'a harness'}, which is not set up on this server.`);
      return;
    }
    if (isForgotten) {
      this.#broadcast({ type: 'agent_reset', threadId: this.#threadId, message: RESET_MESSAGE });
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
    const threadId = this.#threadId;
    return !this.#session && !this.#daos.threadSessionDao.get({ threadId }) && this.#hasMessages();
  }

  #markWorking(): void {
    clearTimeout(this.#idleTimer);
    if (!this.#isWorking) {
      this.#isWorking = true;
      // So that a turn the server is stopped in is known for one when it starts again.
      this.#daos.threadDao.update({ id: this.#threadId, activeTurnStartedAt: new Date() });
      this.#broadcast({ type: 'turn_started', threadId: this.#threadId });
      this.#onStatusChange();
    }
  }

  /** Saves a message; an untitled thread takes its title from the first user message. */
  #addMessage(role: ThreadMessage['role'], content: string): void {
    const threadId = this.#threadId;
    const message = this.#daos.threadMessageDao.create({ threadId, role, content });
    if (role === 'user' && this.#daos.threadDao.get({ id: threadId })?.hasOwnTitle === false) {
      this.#daos.threadDao.update({ id: threadId, title: titleFrom(content), hasOwnTitle: true });
    }
    this.#broadcast({ type: 'message_added', threadId, message: toThreadMessage(message) });
  }

  #hasUnseenEnd(): boolean {
    const thread = this.#daos.threadDao.get({ id: this.#threadId });
    return thread !== null && hasUnseenEnd(thread);
  }

  /** Ends the turn, seen by whoever follows the thread now. An agent that dies between turns has finished nothing. */
  #endWork(): void {
    if (this.#isWorking) {
      const now = new Date();
      const seen = this.#subscribers.size > 0 ? { lastSeenAt: now } : {};
      this.#daos.threadDao.update({ id: this.#threadId, lastFinishedAt: now, activeTurnStartedAt: null, ...seen });
    }
    this.#isWorking = false;
    this.#isStopping = false;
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
    this.#partialReply = '';
    this.#broadcast({ type: 'agent_failed', threadId: this.#threadId, message });
    this.#onStatusChange();
  }

  #broadcast(event: ServerEvent): void {
    for (const subscriber of this.#subscribers) {
      subscriber(event);
    }
  }
}
