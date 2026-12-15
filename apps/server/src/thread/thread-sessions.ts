import type { StartAgent } from '../models/agent.model.ts';
import { ThreadSession } from './thread-session.ts';
import type { ThreadStore } from './thread-store.ts';

/** The live session of each thread, created the first time someone opens it. */
export class ThreadSessions {
  readonly #sessions = new Map<string, ThreadSession>();
  readonly #store: ThreadStore;
  readonly #startAgent: StartAgent;

  constructor(store: ThreadStore, startAgent: StartAgent) {
    this.#store = store;
    this.#startAgent = startAgent;
  }

  /** The thread's session, or undefined when there is no such thread. */
  open(threadId: string): ThreadSession | undefined {
    const existing = this.#sessions.get(threadId);
    if (existing || !this.#store.getThread(threadId)) {
      return existing;
    }
    const session = new ThreadSession(threadId, this.#store, this.#startAgent);
    this.#sessions.set(threadId, session);
    return session;
  }

  close(threadId: string): void {
    this.#sessions.get(threadId)?.close();
    this.#sessions.delete(threadId);
  }

  closeAll(): void {
    for (const threadId of [...this.#sessions.keys()]) {
      this.close(threadId);
    }
  }
}
