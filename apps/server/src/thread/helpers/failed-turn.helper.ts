import type { Turn } from '@cortex/protocol';

import { NO_TOKENS } from '../../harness/harness.constants.ts';

/** The turn of an agent that died in it, which began then: how long it took is known, and not the tokens it used. */
export function failedTurn(startedAt: Date | null | undefined): Turn {
  return { outcome: 'failed', durationMs: startedAt ? Date.now() - startedAt.getTime() : 0, ...NO_TOKENS };
}
