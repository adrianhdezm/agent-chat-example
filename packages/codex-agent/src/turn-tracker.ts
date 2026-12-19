import type { ServerNotification } from './generated/ServerNotification.ts';

interface Waiter {
  readonly isMet: () => boolean;
  readonly wake: () => void;
}

/**
 * Which turn of the thread is under way, from the app server's notifications, and ways to wait for one to begin and for none to be
 * there. A turn can also start unasked, as when a command Codex left running ends.
 */
export class TurnTracker {
  #active: string | undefined;
  #isStarting = false;
  /** The last turn that ended, whose `turn/start` can be answered after it has. */
  #lastEnded: string | undefined;
  #waiters: Waiter[] = [];

  /** The turn under way. Codex can interrupt it from its `turn/started` on, and refuses to before. */
  get active(): string | undefined {
    return this.#active;
  }

  /** Whether a turn was asked for and has not begun. */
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
    }
    this.#settle();
  }

  beginStart(): void {
    this.#isStarting = true;
  }

  /** Called once the turn has begun, or cannot. */
  endStart(): void {
    this.#isStarting = false;
    this.#settle();
  }

  /** Settles once the turn has begun, which it also has when it is over. */
  begun(turnId: string): Promise<void> {
    return this.#until(() => this.#active === turnId || this.#lastEnded === turnId);
  }

  /** Settles once no turn is under way or starting. */
  idle(): Promise<void> {
    return this.#until(() => this.#active === undefined && !this.#isStarting);
  }

  #until(isMet: () => boolean): Promise<void> {
    if (isMet()) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.#waiters.push({ isMet, wake: resolve });
    });
  }

  #settle(): void {
    const met = this.#waiters.filter(({ isMet }) => isMet());
    this.#waiters = this.#waiters.filter((waiter) => !met.includes(waiter));
    for (const { wake } of met) {
      wake();
    }
  }
}
