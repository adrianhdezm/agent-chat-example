import { type HarnessId, type Thread, harnessIdSchema } from '@cortex/protocol';

import { type ThreadRegistry, isRunning, leavingAgentOf } from '../actors/thread-registry.actor.ts';
import { type AgentRow, BUILT_IN_AGENT_ID } from '../db/schemas/agent.schema.ts';
import type { ThreadRow } from '../db/schemas/thread.schema.ts';
import { toThreadAgentColumns } from '../helpers/agent-row.helper.ts';
import { type ThreadChoice, chooseFor, refuseOther } from '../helpers/thread-choice.helper.ts';
import { toThread } from '../helpers/thread-row.helper.ts';
import { threadStatus } from '../helpers/thread.helper.ts';
import { logger } from '../logger.ts';
import { ConflictError } from '../models/conflict-error.model.ts';
import type { HarnessChoice } from '../models/harness.model.ts';
import { NotFoundError } from '../models/not-found-error.model.ts';
import type { ThreadDaos } from '../models/thread-runtime.model.ts';
import type { Workspace } from '../models/workspace.model.ts';

const DEFAULT_TITLE = 'New Thread';

/**
 * The record of the threads: the only way to create, read, change or delete one. Each method does its work, tells the registry what
 * it did, and returns or throws; the registry, a machine, takes it from there, and says when the list changed. What only a live
 * thread knows, whether its agent works and which agent ends a turn, it reads from the registry.
 */
export class ThreadService {
  readonly #daos: ThreadDaos;
  readonly #registry: ThreadRegistry;
  readonly #choice: HarnessChoice;
  readonly #workspace: Workspace;

  constructor(daos: ThreadDaos, registry: ThreadRegistry, choice: HarnessChoice, workspace: Workspace) {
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

  create(title?: string): Thread {
    const agent = this.#builtInAgent(this.#choice.defaultHarness);
    const input = { title: title ?? DEFAULT_TITLE, hasOwnTitle: title !== undefined, ...toThreadAgentColumns(agent) };
    const thread = this.#describe(this.#daos.threadDao.create(input));
    this.#registry.send({ type: 'thread_created', threadId: thread.id });
    return thread;
  }

  /** Deletes the thread for good, with its files, and stops its agent. Throws `NotFoundError` when there is no such thread. */
  delete(threadId: string): void {
    this.#daos.threadDao.delete({ id: threadId });
    this.#registry.send({ type: 'thread_deleted', threadId });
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
    const isSaid = this.#daos.threadMessageDao.hasAny({ threadId });
    const chosen = isSaid ? refuseOther(thread, choice) : chooseFor(thread, choice, { ...this.#daos, harnesses: this.#choice.harnesses });
    if (typeof chosen === 'string') {
      throw new ConflictError(chosen);
    }
    if (chosen !== undefined && Object.keys(chosen).length > 0) {
      this.#daos.threadDao.update({ id: threadId, ...chosen });
      this.#registry.send({ type: 'thread_updated', threadId });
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
      this.#registry.send({ type: 'agent_replaced', threadIds: moved });
    }
  }

  /** A thread as the clients see it, with its status, and with the agent that is on a turn when that is another by now. */
  #describe(thread: ThreadRow): Thread {
    const described = toThread(thread, threadStatus(thread, isRunning(this.#registry, thread.id)));
    const leavingAgent = leavingAgentOf(this.#registry, thread.id);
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
