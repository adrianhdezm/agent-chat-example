import type { z } from 'zod';

import { type TokenUsage, tokenUsageSchema } from '@cortex/protocol';

import { NO_TOKENS } from '../harness.constants.ts';

/**
 * The tokens a session took so far, as what continues it has them. The cache writes are null in one saved before they were counted: how
 * many there were by then is not known.
 */
export const savedTokensSchema = tokenUsageSchema.extend({
  cacheWriteInputTokens: tokenUsageSchema.shape.cacheWriteInputTokens.nullable().default(null)
});
export type SavedTokens = z.infer<typeof savedTokensSchema>;

/**
 * What was used between two readings of a running total, as harnesses give one and a thread shows each turn's own. When the cache writes
 * of the first are not known, none are said: all of the total's would be more than the turn read.
 */
export function tokensSince(before: SavedTokens, total: SavedTokens): TokenUsage {
  const writes = total.cacheWriteInputTokens ?? 0;
  // A total below the last one started again from zero.
  const hasRestarted =
    total.inputTokens < before.inputTokens ||
    total.cachedInputTokens < before.cachedInputTokens ||
    writes < (before.cacheWriteInputTokens ?? 0) ||
    total.outputTokens < before.outputTokens;
  const start = hasRestarted ? NO_TOKENS : before;
  return {
    inputTokens: total.inputTokens - start.inputTokens,
    cachedInputTokens: total.cachedInputTokens - start.cachedInputTokens,
    cacheWriteInputTokens: writes - (start.cacheWriteInputTokens ?? writes),
    outputTokens: total.outputTokens - start.outputTokens
  };
}
