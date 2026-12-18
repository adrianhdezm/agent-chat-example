import type { ServerNotification } from './generated/ServerNotification.ts';

/**
 * Which turn of the thread is under way, from the app server's notifications and the answers to `turn/start`, and a way to wait
 * until none is. A turn can also start unasked, as when a command Codex left running ends.
 */
export class TurnTracker {
  #active: string | undefined;
  #isStarting = false;
  /** The last turn that ended, whose `turn/start` can be answered after it has. */
  #lastEnded: string | undefined;
  #waiters: (() => void)[] = [];

  /** The turn under way. */
  get active(): string | undefined {
    return this.#active;
  }

  /** Whether a `turn/start` waits for its answer. */
  get isStarting(): boolean {
    return this.#isStarting;
  }

  observe(notification: ServerNotification): void {
    if (notification.method === 'turn/started') {
      this.#active = notification.params.turn.id;
    } else if (notification.method === 'turn/completed') {
      const { id } = notification.params.turn;
      this.#lastEnded = id;
      if (this.#active === id) {
        this.#active = undefined;
      }
      this.#settle();
    }
  }

  beginStart(): void {
    this.#isStarting = true;
  }

  /** `turnId` is the turn the app server answered with, if it did. */
  endStart(turnId: string | undefined): void {
    this.#isStarting = false;
    if (turnId !== undefined && turnId !== this.#lastEnded) {
      this.#active ??= turnId;
    }
    this.#settle();
  }

  /** Settles once no turn is under way or starting. */
  idle(): Promise<void> {
    if (this.#isIdle()) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.#waiters.push(resolve);
    });
  }

  #isIdle(): boolean {
    return this.#active === undefined && !this.#isStarting;
  }

  #settle(): void {
    if (!this.#isIdle()) {
      return;
    }
    const waiters = this.#waiters;
    this.#waiters = [];
    for (const wake of waiters) {
      wake();
    }
  }
}
