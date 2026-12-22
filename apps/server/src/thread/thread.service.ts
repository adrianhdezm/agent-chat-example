import { type HarnessId, type ServerEvent, type Thread, type ThreadMessage, type Turn, harnessIdSchema } from '@cortex/protocol';

import { toThreadAgentColumns } from '../agent/agent-row.ts';
import type { AgentDao } from '../agent/agent.dao.ts';
import { type AgentRow, BUILT_IN_AGENT_ID } from '../agent/agent.schema.ts';
import type { HarnessChoice, JsonValue } from '../harness/harness.ts';
import { ConflictError } from '../platform/errors/conflict-error.ts';
import { NotFoundError } from '../platform/errors/not-found-error.ts';
import { logger } from '../platform/logger.ts';
import type { ThreadMessageDao } from './storage/thread-message.dao.ts';
import type { ThreadSessionDao } from './storage/thread-session.dao.ts';
import type { ThreadToolCallDao } from './storage/thread-tool-call.dao.ts';
import type { ThreadTurnDao } from './storage/thread-turn.dao.ts';
import type { ThreadDao } from './storage/thread.dao.ts';
import type { ThreadRow } from './storage/thread.schema.ts';
import { type ThreadChoice, chooseFor, refuseOther } from './thread-choice.ts';
import { historyOf } from './thread-history.ts';
import { type ThreadRegistry, isRunning, leavingAgentOf } from './thread-registry.actor.ts';
import { toThread, toThreadMessage } from './thread-row.ts';
import { threadStatus, titleFrom } from './thread-status.ts';
import type { Workspace } from './workspace.service.ts';

const DEFAULT_TITLE = 'New Thread';

/** The DAOs of the threads, and of the agents they can have, which the thread services read and write through. */
export interface ThreadDaos {
  readonly agentDao: AgentDao;
  readonly threadDao: ThreadDao;
  readonly threadMessageDao: ThreadMessageDao;
  readonly threadTurnDao: ThreadTurnDao;
  readonly threadToolCallDao: ThreadToolCallDao;
  readonly threadSessionDao: ThreadSessionDao;
}

type Event<T extends ServerEvent['type']> = Extract<ServerEvent, { type: T }>;
type ToolStarted = Omit<Event<'tool_started'>, 'type' | 'threadId' | 'seq'>;
type ThreadHistory = Pick<Event<'subscribed'>, 'messages' | 'turns' | 'toolCalls'>;

/**
 * The record of the threads: the only way to read or write one, for the routes and for the thread machines alike.
 *
 * What the routes and commands call does its work, tells the registry what it did, and returns or throws; the registry, a machine,
 * takes it from there, and says when the list changed. What only a live thread knows, whether its agent works and which agent ends a
 * turn, it reads from the registry.
 *
 * What a thread machine calls, as its turns go, gives back with each write the event that says what was saved, for the machine to
 * tell its clients, so that nobody is told what is not saved.
 */
export class ThreadService {
  readonly #daos: ThreadDaos;
  // The registry is built after this service, as its threads use it: it is read only once both are.
  readonly #registry: () => ThreadRegistry;
  readonly #choice: HarnessChoice;
  readonly #workspace: Workspace;

  constructor(daos: ThreadDaos, registry: () => ThreadRegistry, choice: HarnessChoice, workspace: Workspace) {
    this.#daos = daos;
    this.#registry = registry;
    this.#choice = choice;
    this.#workspace = workspace;
  }

  /** Every thread, the most recently active first. */
  list(): Thread[] {
    return this.#daos.threadDao.listAll().map((thread) => this.#describe(thread));
  }

  /** Throws `NotFoundError` when there is no such thread. */
  get(threadId: string): Thread {
    const thread = this.#daos.threadDao.get({ id: threadId });
    if (!thread) {
      throw new NotFoundError('Thread', threadId);
    }
    return this.#describe(thread);
  }

  /** The thread as it is saved, with its agent's columns, or `null` when there is no such thread. */
  row(threadId: string): ThreadRow | null {
    return this.#daos.threadDao.get({ id: threadId });
  }

  create(title?: string): Thread {
    const agent = this.#builtInAgent(this.#choice.defaultHarness);
    const input = { title: title ?? DEFAULT_TITLE, hasOwnTitle: title !== undefined, ...toThreadAgentColumns(agent) };
    const thread = this.#describe(this.#daos.threadDao.create(input));
    this.#registry().send({ type: 'thread_created', threadId: thread.id });
    return thread;
  }

  /** Deletes the thread for good, with its files, and stops its agent. Throws `NotFoundError` when there is no such thread. */
  delete(threadId: string): void {
    this.#daos.threadDao.delete({ id: threadId });
    this.#registry().send({ type: 'thread_deleted', threadId });
    void this.#removeFiles(threadId);
  }

  /**
   * Gives the thread the agent a message chooses while nothing has been said in it, before the message goes to it. Throws
   * `NotFoundError` when there is no such thread, and `ConflictError`, which says why, when it cannot; then nothing changes.
   */
  choose(threadId: string, choice: ThreadChoice): void {
    const thread = this.#daos.threadDao.get({ id: threadId });
    if (!thread) {
      throw new NotFoundError('Thread', threadId);
    }
    const isSaid = this.hasMessages(threadId);
    const chosen = isSaid ? refuseOther(thread, choice) : chooseFor(thread, choice, { ...this.#daos, harnesses: this.#choice.harnesses });
    if (typeof chosen === 'string') {
      throw new ConflictError(chosen);
    }
    if (chosen !== undefined && Object.keys(chosen).length > 0) {
      this.#daos.threadDao.update({ id: threadId, ...chosen });
      this.#registry().send({ type: 'thread_updated', threadId });
    }
  }

  /**
   * Ends, as `interrupted`, each turn that was under way when the server stopped: no agent runs it any longer. The thread then has
   * news nobody has seen. Called once, at start, before anyone opens a thread.
   */
  endInterruptedTurns(): void {
    const { threadDao, threadTurnDao } = this.#daos;
    for (const { id } of threadDao.listWithActiveTurn()) {
      threadTurnDao.create({ threadId: id, outcome: 'interrupted', durationMs: 0, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 });
      threadDao.update({ id, lastFinishedAt: new Date() });
    }
  }

  /**
   * Has the threads with an agent go on with the built-in one of their harness, which is not always that of the agent: it may have
   * been changed since. A session would stay the agent it began with, so they start anew, without what was said before.
   */
  moveToBuiltIn(agentId: string): void {
    const moved = harnessIdSchema.options.flatMap((harness) =>
      this.#daos.threadDao.replaceAgent({ agentId, harness }, toThreadAgentColumns(this.#builtInAgent(harness)))
    );
    if (moved.length > 0) {
      this.#registry().send({ type: 'agent_replaced', threadIds: moved });
    }
  }

  /** What is saved of the thread, as the clients get it: what was said, the turns that ended and the tool calls. */
  history(threadId: string): ThreadHistory {
    return historyOf(threadId, this.#daos);
  }

  hasMessages(threadId: string): boolean {
    return this.#daos.threadMessageDao.hasAny({ threadId });
  }

  /** What continues the agent's session, when it was saved. */
  savedSession(threadId: string): { readonly harness: HarnessId; readonly resumeState: JsonValue } | null {
    return this.#daos.threadSessionDao.get({ threadId });
  }

  /** Saves a message, with the `send` that said it; an untitled thread takes its title from the first user message. */
  addMessage(threadId: string, role: ThreadMessage['role'], content: string, commandId: string | null = null): Event<'message_added'> {
    const message = this.#daos.threadMessageDao.create({ threadId, role, content, commandId });
    if (role === 'user' && this.row(threadId)?.hasOwnTitle === false) {
      this.#daos.threadDao.update({ id: threadId, title: titleFrom(content), hasOwnTitle: true });
    }
    return { type: 'message_added', threadId, message: toThreadMessage(message) };
  }

  /** Marks the turn under way, so that one the server is stopped in is known for one when it starts again. */
  startTurn(threadId: string): Event<'turn_started'> {
    this.#daos.threadDao.update({ id: threadId, activeTurnStartedAt: new Date() });
    return { type: 'turn_started', threadId };
  }

  /** Marks the turn over, and seen when someone follows the thread now. */
  finishWork(threadId: string, isSeen: boolean): void {
    const now = new Date();
    this.#daos.threadDao.update({ id: threadId, lastFinishedAt: now, activeTurnStartedAt: null, ...(isSeen ? { lastSeenAt: now } : {}) });
  }

  /** Saves what the turn took. */
  endTurn(threadId: string, turn: Turn): Event<'turn_ended'> {
    const { seq } = this.#daos.threadTurnDao.create({ threadId, ...turn });
    return { type: 'turn_ended', threadId, ...turn, seq };
  }

  startTool(threadId: string, tool: ToolStarted): Event<'tool_started'> {
    const { seq } = this.#daos.threadToolCallDao.create({ threadId, ...tool });
    return { type: 'tool_started', threadId, ...tool, seq };
  }

  finishTool(threadId: string, toolUseId: string, isError: boolean): Event<'tool_finished'> {
    this.#daos.threadToolCallDao.finish({ threadId, toolUseId, isError });
    return { type: 'tool_finished', threadId, toolUseId, isError };
  }

  /** Marks what the agent finished as seen, when it was not yet. Whether it was not. */
  markSeen(threadId: string): boolean {
    const thread = this.row(threadId);
    if (!thread || threadStatus(thread, false) !== 'finished') {
      return false;
    }
    this.#daos.threadDao.update({ id: threadId, lastSeenAt: new Date() });
    return true;
  }

  saveSession(threadId: string, harness: HarnessId, resumeState: JsonValue): void {
    this.#daos.threadSessionDao.save({ threadId, harness, resumeState });
  }

  /** Forgets what continued the session: the agent goes on without what was said. */
  resetSession(threadId: string, message: string): Event<'agent_reset'> {
    this.#daos.threadSessionDao.delete({ threadId });
    return { type: 'agent_reset', threadId, message };
  }

  /** A thread as the clients see it, with its status, and with the agent that is on a turn when that is another by now. */
  #describe(thread: ThreadRow): Thread {
    const registry = this.#registry();
    const described = toThread(thread, threadStatus(thread, isRunning(registry, thread.id)));
    const leavingAgent = leavingAgentOf(registry, thread.id);
    return leavingAgent ? { ...described, agent: leavingAgent } : described;
  }

  #builtInAgent(harness: HarnessId): AgentRow {
    const id = BUILT_IN_AGENT_ID[harness];
    const agent = this.#daos.agentDao.get({ id });
    if (!agent) {
      throw new NotFoundError('Agent', id);
    }
    return agent;
  }

  async #removeFiles(threadId: string): Promise<void> {
    try {
      await this.#workspace.remove(threadId);
    } catch (err) {
      logger.error({ err, threadId }, 'files not removed');
    }
  }
}
