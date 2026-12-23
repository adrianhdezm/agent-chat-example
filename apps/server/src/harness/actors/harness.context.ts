import type { ActorRef, Snapshot } from 'xstate';

import type { HarnessEvent, HarnessFailure, SessionStart } from '../harness.interface.ts';

/** What a harness is told by its thread. */
export type HarnessCommand = { readonly type: 'prompt'; readonly content: string } | { readonly type: 'interrupt' };

/** What a harness tells its thread: what its session does and says of itself. */
export type HarnessReport = HarnessEvent | HarnessFailure;

/** The actor a harness reports to: whatever takes what it tells, as its thread does. */
export type HarnessParent = ActorRef<Snapshot<unknown>, HarnessReport>;

/** What a harness machine is started with: what its session is started with, and the actor it reports to. */
export interface HarnessInput {
  readonly start: SessionStart;
  readonly parent: HarnessParent;
}

/** What the machine of a session holds: what it was started with, and whether a stop waits for its turn to begin. */
export interface HarnessContext extends HarnessInput {
  readonly interruptKept: boolean;
}

/** What the machine of a session hears: its thread's commands, and what its session does and says of itself. */
export type HarnessMachineEvent = HarnessCommand | HarnessReport;
