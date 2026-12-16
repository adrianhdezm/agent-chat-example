import type { Thread } from '@agent-chat/protocol';

import type { StartAgent } from '../models/agent.model.ts';
import type { StoredThread, ThreadStore } from '../storage/thread-store.ts';
import { LiveThread } from './live-thread.ts';

/** The threads that are live, each since the first time someone opened it, and what changes the list of all threads. */
export class LiveThreadRegistry {
  readonly #threads = new Map<string, LiveThread>();
  readonly #store: ThreadStore;
  readonly #startAgent: StartAgent;
  readonly #listeners = new Set<() => void>();

  constructor(store: ThreadStore, startAgent: StartAgent) {
    this.#store = store;
    this.#startAgent = startAgent;
  }

  /** Calls the listener when a thread is created or deleted, or starts or ends a turn. */
  onThreadsChange(listener: () => void): void {
    this.#listeners.add(listener);
  }

  /** A thread as the clients see it, with whether its agent is working. */
  describe(thread: StoredThread): Thread {
    return { ...thread, isWorking: this.#threads.get(thread.id)?.isWorking ?? false };
  }

  create(title?: string): Thread {
    const thread = this.describe(this.#store.createThread(title));
    this.#notify();
    return thread;
  }

  /** The live thread, or undefined when there is no such thread. */
  open(threadId: string): LiveThread | undefined {
    const existing = this.#threads.get(threadId);
    if (existing || !this.#store.getThread(threadId)) {
      return existing;
    }
    const thread = new LiveThread(threadId, this.#store, this.#startAgent, () => {
      this.#notify();
    });
    this.#threads.set(threadId, thread);
    return thread;
  }

  /** Deletes the thread for good and stops its agent. Whether there was one to delete. */
  delete(threadId: string): boolean {
    const isDeleted = this.#store.deleteThread(threadId);
    this.#threads.get(threadId)?.closeAsDeleted();
    this.#threads.delete(threadId);
    if (isDeleted) {
      this.#notify();
    }
    return isDeleted;
  }

  /** Stops every agent; the threads stay in the store. */
  closeAll(): void {
    for (const thread of this.#threads.values()) {
      thread.close();
    }
    this.#threads.clear();
  }

  #notify(): void {
    for (const listener of this.#listeners) {
      listener();
    }
  }
}
