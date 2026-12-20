import type { Query } from '@anthropic-ai/claude-agent-sdk';

import type { HarnessEvent } from '../models/harness.model.ts';

/**
 * Stops the turns of a session. The SDK drops an interrupt that comes before the turn of its message has begun, and the turn goes on: so
 * one that comes in between waits for it.
 */
export class TurnStopper {
  #isUnderWay = false;
  /** Whether a message was given whose turn has not begun. */
  #isExpected = false;
  #waiting: PromiseWithResolvers<void> | undefined;

  /** A message was given. During a turn, the SDK may answer it within that one. */
  expectTurn(): void {
    this.#isExpected = !this.#isUnderWay;
  }

  observe({ type }: HarnessEvent, running: Query): void {
    if (type === 'turn_ended') {
      this.#isUnderWay = false;
    }
    if (type === 'turn_started') {
      this.#isUnderWay = true;
      this.#isExpected = false;
      if (this.#waiting) {
        const { resolve, reject } = this.#waiting;
        this.#waiting = undefined;
        // What comes of it is for whoever asked.
        running.interrupt().then(() => {
          resolve();
        }, reject);
      }
    }
  }

  /** Settles once the SDK has taken the interrupt. Without a turn to stop, it does nothing. */
  async stop(running: Query | undefined): Promise<void> {
    if (this.#isExpected) {
      this.#waiting ??= Promise.withResolvers();
      await this.#waiting.promise;
    } else if (this.#isUnderWay) {
      await running?.interrupt();
    }
  }

  /** Ends the wait for a turn that will not come. */
  close(): void {
    this.#isExpected = false;
    this.#waiting?.resolve();
  }
}
