import type { TokenUsage } from '@cortex/protocol';

import { NO_TOKENS } from '../harness.constants.ts';

/** What was used between two readings of a running total, as harnesses give one and a thread shows each turn's own. */
export function tokensSince(before: TokenUsage, total: TokenUsage): TokenUsage {
  // A total below the last one started again from zero.
  const hasRestarted =
    total.inputTokens < before.inputTokens ||
    total.cachedInputTokens < before.cachedInputTokens ||
    total.cacheWriteInputTokens < before.cacheWriteInputTokens ||
    total.outputTokens < before.outputTokens;
  const start = hasRestarted ? NO_TOKENS : before;
  return {
    inputTokens: total.inputTokens - start.inputTokens,
    cachedInputTokens: total.cachedInputTokens - start.cachedInputTokens,
    cacheWriteInputTokens: total.cacheWriteInputTokens - start.cacheWriteInputTokens,
    outputTokens: total.outputTokens - start.outputTokens
  };
}
