import { type HarnessId, type NewThread, type Thread, harnessIdSchema } from '@cortex/protocol';

import { type AgentRow, BUILT_IN_AGENT_ID } from '../db/schemas/agent.schema.ts';
import { DEFAULT_ENVIRONMENT_ID, type EnvironmentRow } from '../db/schemas/environment.schema.ts';
import type { CreateThreadInput, ThreadAgentInput, ThreadRow } from '../db/schemas/thread.schema.ts';
import { toThreadAgentColumns } from '../helpers/agent-row.helper.ts';
import { toThreadEnvironmentColumns } from '../helpers/environment-row.helper.ts';
import { hasUnseenEnd, toThread } from '../helpers/thread-row.helper.ts';
import { logger } from '../logger.ts';
import type { HarnessChoice } from '../models/agent.model.ts';
import type { ThreadDaos, ThreadRuntime } from '../models/app-context.model.ts';
import { ConflictError } from '../models/conflict-error.model.ts';
import { NotFoundError } from '../models/error.model.ts';
import { LiveThread } from './live-thread.ts';

const DEFAULT_TITLE = 'New Thread';

/** The agent without what it may do, which a thread keeps when another agent takes over. */
function agentOnly({ canWrite: _canWrite, ...agent }: ReturnType<typeof toThreadAgentColumns>): ThreadAgentInput {
  return agent;
}

/** The threads that are live, each since the first time someone opened it, and what changes the list of all threads. */
export class LiveThreadRegistry {
  readonly #threads = new Map<string, LiveThread>();
  readonly #daos: ThreadDaos;
  readonly #choice: HarnessChoice;
  readonly #places: Pick<ThreadRuntime, 'workspace' | 'workingCopyRegistry'>;
  readonly #listeners = new Set<() => void>();

  constructor(daos: ThreadDaos, choice: HarnessChoice, places: Pick<ThreadRuntime, 'workspace' | 'workingCopyRegistry'>) {
    this.#daos = daos;
    this.#choice = choice;
    this.#places = places;
  }

  /** The harnesses this server can run, and the one whose built-in agent a new thread is with. */
  get choice(): HarnessChoice {
    return this.#choice;
  }

  /** Calls the listener when a thread is created or deleted, or its status or agent changes. */
  onThreadsChange(listener: () => void): void {
    this.#listeners.add(listener);
  }

  /** A thread as the clients see it, with its status, and with the agent that is on a turn when that is another by now. */
  describe(thread: ThreadRow): Thread {
    const live = this.#threads.get(thread.id);
    const branch = thread.workingCopyId === null ? thread.startBranch : this.#places.workingCopyRegistry.branchOf(thread.workingCopyId);
    const described = toThread(thread, live?.status ?? (hasUnseenEnd(thread) ? 'finished' : 'waiting'), branch);
    return live?.leavingAgent ? { ...described, agent: live.leavingAgent } : described;
  }

  /** Makes a thread with the default agent, in the default environment, or in the files of the thread it is put beside. */
  create({ title, besideThreadId }: NewThread = {}): Thread {
    const agent = this.#builtInAgent(this.#choice.defaultHarness);
    const input = {
      title: title ?? DEFAULT_TITLE,
      hasOwnTitle: title !== undefined,
      ...toThreadAgentColumns(agent),
      ...(besideThreadId === undefined ? toThreadEnvironmentColumns(this.#defaultEnvironment()) : this.#placeBeside(besideThreadId))
    };
    const thread = this.describe(this.#daos.threadDao.create(input));
    this.#notify();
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

  /** The live thread, or undefined when there is no such thread. */
  open(threadId: string): LiveThread | undefined {
    const existing = this.#threads.get(threadId);
    if (existing || !this.#daos.threadDao.get({ id: threadId })) {
      return existing;
    }
    const thread = new LiveThread(threadId, this.#daos, { harnesses: this.#choice.harnesses, ...this.#places }, () => {
      this.#notify();
    });
    this.#threads.set(threadId, thread);
    return thread;
  }

  /** Deletes the thread for good, with its working copy when no other thread shares it, and stops its agent. Whether there was one to delete. */
  delete(threadId: string): boolean {
    const thread = this.#daos.threadDao.get({ id: threadId });
    const isDeleted = this.#deleteSaved(threadId);
    this.#threads.get(threadId)?.closeAsDeleted();
    this.#threads.delete(threadId);
    if (thread) {
      this.#removeFiles(thread);
    }
    if (isDeleted) {
      this.#notify();
    }
    return isDeleted;
  }

  /**
   * Has the threads with an agent go on with the built-in one of their harness, which is not always that of the agent: it may have
   * been changed since. A session would stay the agent it began with, so they start anew, without what was said before. One that could
   * not change files still cannot.
   */
  moveToBuiltIn(agentId: string): void {
    const moved = harnessIdSchema.options.flatMap((harness) =>
      this.#daos.threadDao.replaceAgent({ agentId, harness }, agentOnly(toThreadAgentColumns(this.#builtInAgent(harness))))
    );
    for (const id of moved) {
      this.#threads.get(id)?.startAnew();
    }
    if (moved.length > 0) {
      this.#notify();
    }
  }

  /** Has the threads of an environment go by its new name. */
  renameEnvironment(environmentId: string, name: string): void {
    if (this.#daos.threadDao.renameEnvironment({ environmentId, name }) > 0) {
      this.#notify();
    }
  }

  /** Stops every agent; the threads stay saved. */
  closeAll(): void {
    for (const thread of this.#threads.values()) {
      thread.close();
    }
    this.#threads.clear();
  }

  /** Where a thread is that is put beside another one: in the same working copy. */
  #placeBeside(threadId: string): Pick<CreateThreadInput, 'environmentId' | 'environmentName' | 'environmentText' | 'workingCopyId'> {
    const thread = this.#daos.threadDao.get({ id: threadId });
    if (!thread) {
      throw new NotFoundError('Thread', threadId);
    }
    const { environmentId, environmentName, environmentText, workingCopyId } = thread;
    if (workingCopyId === null) {
      throw new ConflictError('That thread has no files of its own to share');
    }
    return { environmentId, environmentName, environmentText, workingCopyId };
  }

  /** Removes what only a deleted thread had. */
  #removeFiles({ id, workingCopyId, environmentId, canWrite }: ThreadRow): void {
    const { workingCopyRegistry, workspace } = this.#places;
    if (workingCopyId !== null && this.#daos.threadDao.countInWorkingCopy({ workingCopyId }) === 0) {
      void workingCopyRegistry.remove(workingCopyId);
    }
    if (!canWrite) {
      const folder = environmentId === null ? null : (this.#daos.environmentDao.get({ id: environmentId })?.folder ?? null);
      workspace.removeNotes(folder, id).catch((err: unknown) => {
        logger.error({ err, threadId: id }, 'notes not removed');
      });
    }
  }

  #builtInAgent(harness: HarnessId): AgentRow {
    const id = BUILT_IN_AGENT_ID[harness];
    const agent = this.#daos.agentDao.get({ id });
    if (!agent) {
      throw new NotFoundError('Agent', id);
    }
    return agent;
  }

  #defaultEnvironment(): EnvironmentRow {
    const environment = this.#daos.environmentDao.get({ id: DEFAULT_ENVIRONMENT_ID });
    if (!environment) {
      throw new NotFoundError('Environment', DEFAULT_ENVIRONMENT_ID);
    }
    return environment;
  }

  #deleteSaved(threadId: string): boolean {
    try {
      this.#daos.threadDao.delete({ id: threadId });
      return true;
    } catch (err) {
      if (err instanceof NotFoundError) {
        return false;
      }
      throw err;
    }
  }

  #notify(): void {
    for (const listener of this.#listeners) {
      listener();
    }
  }
}
