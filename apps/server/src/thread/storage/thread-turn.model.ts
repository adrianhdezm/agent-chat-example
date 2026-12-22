import type { z } from 'zod';

import type { ThreadTurn } from '@cortex/protocol';

import type { createThreadTurnInputSchema, selectThreadTurnSchema } from './thread-turn.schema.ts';

/** A turn of a thread, as it is saved. */
export type ThreadTurnModel = z.infer<typeof selectThreadTurnSchema>;
export type CreateThreadTurnInput = z.infer<typeof createThreadTurnInputSchema>;

export function toThreadTurn(model: ThreadTurnModel): ThreadTurn {
  const { outcome, durationMs, inputTokens, cachedInputTokens, outputTokens, seq } = model;
  return { outcome, durationMs, inputTokens, cachedInputTokens, outputTokens, seq };
}
