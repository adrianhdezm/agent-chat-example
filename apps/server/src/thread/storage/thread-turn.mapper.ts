import type { ThreadTurn } from '@cortex/protocol';

import type { ThreadTurnModel } from './thread-turn.schema.ts';

export function toThreadTurn(model: ThreadTurnModel): ThreadTurn {
  const { outcome, durationMs, inputTokens, cachedInputTokens, cacheWriteInputTokens, outputTokens, seq } = model;
  return { outcome, durationMs, inputTokens, cachedInputTokens, cacheWriteInputTokens, outputTokens, seq };
}
