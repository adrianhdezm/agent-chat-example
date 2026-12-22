import type { HarnessId } from '@cortex/protocol';

import { type HarnessMachine, createHarnessMachine, sessionFor } from './harness.actor.ts';
import type { Harness } from './harness.interface.ts';
import { PendingWork } from './pending-work.ts';

/** What runs the sessions of the harnesses. */
export interface HarnessRunner {
  /** The machine of one session, for a thread to start. */
  readonly machine: HarnessMachine;
  /** Settles once the process of each session that was closed so far has ended. */
  readonly settled: () => Promise<void>;
}

export function createHarnessRunner(harnesses: ReadonlyMap<HarnessId, Harness>): HarnessRunner {
  const closing = new PendingWork();
  return { machine: createHarnessMachine({ session: sessionFor(harnesses, closing) }), settled: () => closing.settled() };
}
