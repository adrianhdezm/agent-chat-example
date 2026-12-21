import { type HarnessId, type Thread, type ThreadMessage, harnessIdSchema } from '@cortex/protocol';

import { LiveThread } from '../actors/live-thread.actor.ts';
import { type AgentRow, BUILT_IN_AGENT_ID } from '../db/schemas/agent.schema.ts';
import type { ThreadRow } from '../db/schemas/thread.schema.ts';
import { toThreadAgentColumns } from '../helpers/agent-row.helper.ts';
import { Emitter } from '../helpers/emitter.helper.ts';
import { toThread, toThreadMessage } from '../helpers/thread-row.helper.ts';
import { hasUnseenEnd } from '../helpers/thread.helper.ts';
import { logger } from '../logger.ts';
import type { ThreadDaos } from '../models/app-context.model.ts';
import type { HarnessChoice } from '../models/harness.model.ts';
import { NotFoundError } from '../models/not-found-error.model.ts';
import type { Workspace } from '../models/workspace.model.ts';

const DEFAULT_TITLE = 'New Thread';

/** The registry of live threads, each an actor from the time someone opens it until it is idle, and what changes the list of all threads. */
export class LiveThreadRegistry {
  readonly #threads = new Map<string, LiveThread>();
  readonly #daos: ThreadDaos;
  readonly #choice: HarnessChoice;
  readonly #workspace: Workspace;
  readonly #changes = new Emitter();

  constructor(daos: ThreadDaos, choice: HarnessChoice, workspace: Workspace) {
    this.#daos = daos;
    this.#choice = choice;
    this.#workspace = workspace;
  }

  /** Calls the listener when a thread is created or deleted, or its status or agent changes. */
  onThreadsChange(listener: () => void): void {
    this.#changes.on(listener);
  }

  /** Every thread, the most recently active first. */
  list(): Thread[] {
    return this.#daos.threadDao.listAll().map((thread) => this.#describe(thread));
  }

  /** Throws `NotFoundError` when there is no such thread. */
  get(threadId: string): Thread {
    return this.#describe(this.#requireSaved(threadId));
  }

  /** What was said in the thread, in order. Throws `NotFoundError` when there is no such thread. */
  listMessages(threadId: string): ThreadMessage[] {
    this.#requireSaved(threadId);
    return this.#daos.threadMessageDao.listByThread({ threadId }).map(toThreadMessage);
  }

  /** A thread as the clients see it, with its status, and with the agent that is on a turn when that is another by now. */
  #describe(thread: ThreadRow): Thread {
    const live = this.#threads.get(thread.id);
    const described = toThread(thread, live?.status ?? (hasUnseenEnd(thread) ? 'finished' : 'waiting'));
    return live?.leavingAgent ? { ...described, agent: live.leavingAgent } : described;
  }

  create(title?: string): Thread {
    const agent = this.#builtInAgent(this.#choice.defaultHarness);
    const input = {
      title: title ?? DEFAULT_TITLE,
      hasOwnTitle: title !== undefined,
      ...toThreadAgentColumns(agent)
    };
    const thread = this.#describe(this.#daos.threadDao.create(input));
    this.#changes.emit();
    return thread;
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
   * The live thread, made the first time it is opened, and let go of once it is idle: nobody follows it, and it has no turn, session
   * or message that waits. Throws `NotFoundError` when there is no such thread.
   */
  open(threadId: string): LiveThread {
    const existing = this.#threads.get(threadId);
    if (existing) {
      return existing;
    }
    this.#requireSaved(threadId);
    const runtime = { harnesses: this.#choice.harnesses, workspace: this.#workspace };
    const thread = new LiveThread(threadId, this.#daos, runtime, {
      onStatusChange: () => {
        this.#changes.emit();
      },
      onIdle: () => {
        if (thread.isIdle && this.#threads.get(threadId) === thread) {
          this.#threads.delete(threadId);
        }
      }
    });
    this.#threads.set(threadId, thread);
    return thread;
  }

  /** How many threads are live; for the tests. */
  get liveCount(): number {
    return this.#threads.size;
  }

  /** Deletes the thread for good, with its files, and stops its agent. Throws `NotFoundError` when there is no such thread. */
  delete(threadId: string): void {
    this.#daos.threadDao.delete({ id: threadId });
    this.#threads.get(threadId)?.closeAsDeleted();
    this.#threads.delete(threadId);
    void this.#removeFiles(threadId);
    this.#changes.emit();
  }

  /**
   * Has the threads with an agent go on with the built-in one of their harness, which is not always that of the agent: it may have
   * been changed since. A session would stay the agent it began with, so they start anew, without what was said before.
   */
  moveToBuiltIn(agentId: string): void {
    const moved = harnessIdSchema.options.flatMap((harness) =>
      this.#daos.threadDao.replaceAgent({ agentId, harness }, toThreadAgentColumns(this.#builtInAgent(harness)))
    );
    for (const id of moved) {
      this.#threads.get(id)?.startAnew();
    }
    if (moved.length > 0) {
      this.#changes.emit();
    }
  }

  /** Stops every agent; the threads stay saved. */
  closeAll(): void {
    for (const thread of this.#threads.values()) {
      thread.close();
    }
    this.#threads.clear();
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

  #requireSaved(threadId: string): ThreadRow {
    const thread = this.#daos.threadDao.get({ id: threadId });
    if (!thread) {
      throw new NotFoundError('Thread', threadId);
    }
    return thread;
  }
}
