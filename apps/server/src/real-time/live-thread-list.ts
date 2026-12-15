import type { StartAgent } from '../models/agent.model.ts';
import type { ThreadStore } from '../storage/thread-store.ts';
import { LiveThread } from './live-thread.ts';

/** The threads that are live, each since the first time someone opened it. */
export class LiveThreadList {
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

  close(threadId: string): void {
    this.#threads.get(threadId)?.close();
    this.#threads.delete(threadId);
  }

  closeAll(): void {
    for (const threadId of [...this.#threads.keys()]) {
      this.close(threadId);
    }
  }
}
