import { LiveThreadActor } from '../actors/live-thread.actor.ts';
import { Emitter } from '../helpers/emitter.helper.ts';
import { NotFoundError } from '../models/not-found-error.model.ts';
import type { ThreadRuntime } from '../models/thread-runtime.model.ts';
import type { LiveThreadService } from './live-thread.service.ts';

/**
 * The directory of live threads: an actor for each thread from the time someone opens it until it is idle, as nobody follows it and it
 * has no turn, session or message that waits. It keeps no rules of threads: `ThreadService` does.
 */
export class LiveThreadRegistryService {
  readonly #actors = new Map<string, LiveThreadActor>();
  readonly #live: LiveThreadService;
  readonly #runtime: ThreadRuntime;
  readonly #statusChanges = new Emitter();

  constructor(live: LiveThreadService, runtime: ThreadRuntime) {
    this.#live = live;
    this.#runtime = runtime;
  }

  /** Calls the listener when the status of a live thread may have changed, or the agent it is with. */
  onStatusChange(listener: () => void): void {
    this.#statusChanges.on(listener);
  }

  /** The actor of the thread, made the first time it is opened. Throws `NotFoundError` when there is no such thread. */
  open(threadId: string): LiveThreadActor {
    const existing = this.#actors.get(threadId);
    if (existing) {
      return existing;
    }
    if (!this.#live.thread(threadId)) {
      throw new NotFoundError('Thread', threadId);
    }
    const actor = new LiveThreadActor(threadId, this.#live, this.#runtime);
    actor.onStatusChange(() => {
      this.#statusChanges.emit();
    });
    actor.onIdle(() => {
      if (actor.isIdle && this.#actors.get(threadId) === actor) {
        this.#actors.delete(threadId);
      }
    });
    this.#actors.set(threadId, actor);
    return actor;
  }

  /** The actor of the thread while it is live, for what only it knows. */
  find(threadId: string): LiveThreadActor | undefined {
    return this.#actors.get(threadId);
  }

  /** Tells whoever follows the thread that it was deleted, and stops its agent. */
  closeAsDeleted(threadId: string): void {
    this.#actors.get(threadId)?.closeAsDeleted();
    this.#actors.delete(threadId);
  }

  /** Stops every agent; the threads stay saved. */
  closeAll(): void {
    for (const actor of this.#actors.values()) {
      actor.close();
    }
    this.#actors.clear();
  }

  /** How many threads are live; for the tests. */
  get liveCount(): number {
    return this.#actors.size;
  }
}
