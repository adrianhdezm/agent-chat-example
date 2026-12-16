import type { StartAgent } from '../models/agent.model.ts';
import type { ThreadStore } from '../storage/thread-store.ts';
import { LiveThread } from './live-thread.ts';

/** The threads that are live, each since the first time someone opened it. */
export class LiveThreadRegistry {
  readonly #threads = new Map<string, LiveThread>();
  readonly #store: ThreadStore;
  readonly #startAgent: StartAgent;

  constructor(store: ThreadStore, startAgent: StartAgent) {
    this.#store = store;
    this.#startAgent = startAgent;
  }

  /** The live thread, or undefined when there is no such thread. */
  open(threadId: string): LiveThread | undefined {
    const existing = this.#threads.get(threadId);
    if (existing || !this.#store.getThread(threadId)) {
      return existing;
    }
    const thread = new LiveThread(threadId, this.#store, this.#startAgent);
    this.#threads.set(threadId, thread);
    return thread;
  }

  /** Deletes the thread for good and stops its agent. Whether there was one to delete. */
  delete(threadId: string): boolean {
    const isDeleted = this.#store.deleteThread(threadId);
    this.#threads.get(threadId)?.closeAsDeleted();
    this.#threads.delete(threadId);
    return isDeleted;
  }

  /** Stops every agent; the threads stay in the store. */
  closeAll(): void {
    for (const thread of this.#threads.values()) {
      thread.close();
    }
    this.#threads.clear();
  }
}
