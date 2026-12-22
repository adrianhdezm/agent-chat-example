import type { HarnessId } from '@cortex/protocol';

import { PendingWork } from '../platform/lib/pending-work.ts';
import { type HarnessMachine, createHarnessMachine } from './actors/harness.actor.ts';
import { sessionFor } from './actors/harness.utils.ts';
import { type AvailableHarnesses, type HarnessSettings, harnessesFrom } from './adapters/harness.factory.ts';

/** The harnesses this server can run, and what runs their sessions. Who else needs a harness names it by its id. */
export class HarnessService {
  readonly #available: ReadonlySet<HarnessId>;
  readonly #closing = new PendingWork();
  /** The one whose built-in agent a new thread is with. */
  readonly defaultHarness: HarnessId;
  /** The machine of one session, for a thread to start. */
  readonly machine: HarnessMachine;

  constructor({ harnesses, defaultHarness }: AvailableHarnesses) {
    this.#available = new Set(harnesses.keys());
    this.defaultHarness = defaultHarness;
    this.machine = createHarnessMachine({ session: sessionFor(harnesses, this.#closing) });
  }

  /** With the harnesses that have credentials. Throws when none has, or the default one has not. */
  static fromSettings(settings: HarnessSettings): HarnessService {
    return new HarnessService(harnessesFrom(settings));
  }

  /** The harnesses this server can run. */
  list(): HarnessId[] {
    return [...this.#available];
  }

  /** Whether this server can run the harness. */
  has(id: HarnessId): boolean {
    return this.#available.has(id);
  }

  /** Settles once the process of each session that was closed so far has ended. */
  settled(): Promise<void> {
    return this.#closing.settled();
  }
}
