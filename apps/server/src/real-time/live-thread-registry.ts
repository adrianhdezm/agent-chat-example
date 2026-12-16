import type { Thread } from '@agent-chat/protocol';

import type { ThreadRow } from '../db/schemas/thread.schema.ts';
import { hasUnseenEnd, toThread } from '../helpers/thread-row.helper.ts';
import type { StartAgent } from '../models/agent.model.ts';
import type { ThreadDaos } from '../models/app-context.model.ts';
import { NotFoundError } from '../models/error.model.ts';
import { LiveThread } from './live-thread.ts';

const DEFAULT_TITLE = 'New Thread';

/** The threads that are live, each since the first time someone opened it, and what changes the list of all threads. */
export class LiveThreadRegistry {
  readonly #threads = new Map<string, LiveThread>();
  readonly #daos: ThreadDaos;
  readonly #startAgent: StartAgent;
  readonly #listeners = new Set<() => void>();

  constructor(daos: ThreadDaos, startAgent: StartAgent) {
    this.#daos = daos;
    this.#startAgent = startAgent;
  }

  /** Calls the listener when a thread is created or deleted, or its status changes. */
  onThreadsChange(listener: () => void): void {
    this.#listeners.add(listener);
  }

  /** A thread as the clients see it, with its status. */
  describe(thread: ThreadRow): Thread {
    const live = this.#threads.get(thread.id);
    return toThread(thread, live?.status ?? (hasUnseenEnd(thread) ? 'finished' : 'waiting'));
  }

  create(title?: string): Thread {
    const thread = this.describe(this.#daos.threadDao.create({ title: title ?? DEFAULT_TITLE, hasOwnTitle: title !== undefined }));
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
    const thread = new LiveThread(threadId, this.#daos, this.#startAgent, () => {
      this.#notify();
    });
    this.#threads.set(threadId, thread);
    return thread;
  }

  /** Deletes the thread for good and stops its agent. Whether there was one to delete. */
  delete(threadId: string): boolean {
    const isDeleted = this.#deleteSaved(threadId);
    this.#threads.get(threadId)?.closeAsDeleted();
    this.#threads.delete(threadId);
    if (isDeleted) {
      this.#notify();
    }
    return isDeleted;
  }

  /** Stops every agent; the threads stay saved. */
  closeAll(): void {
    for (const thread of this.#threads.values()) {
      thread.close();
    }
    this.#threads.clear();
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
