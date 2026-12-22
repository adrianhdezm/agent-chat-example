import type { HarnessEvent, HarnessFailure, SessionStart } from '../harness.interface.ts';

/** What a harness is told by its thread. */
export type HarnessCommand = { readonly type: 'prompt'; readonly content: string } | { readonly type: 'interrupt' };

/** What the machine of a session holds: what it was started with, and whether a stop waits for its turn to begin. */
export interface HarnessContext {
  readonly start: SessionStart;
  readonly interruptKept: boolean;
}

/** What the machine of a session hears: its thread's commands, and what its session does and says of itself. */
export type HarnessMachineEvent = HarnessCommand | HarnessEvent | HarnessFailure;
