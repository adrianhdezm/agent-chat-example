import { z } from 'zod';

export const tokenUsageSchema = z.object({
  /** What the model read, cached or not: every step of a turn reads the thread so far again. */
  inputTokens: z.int().nonnegative(),
  /** The part of `inputTokens` that was read from the cache. */
  cachedInputTokens: z.int().nonnegative(),
  /** The part of `inputTokens` that was written to the cache, for a later step to read. */
  cacheWriteInputTokens: z.int().nonnegative(),
  /** What the model wrote, tool calls and thinking included. */
  outputTokens: z.int().nonnegative()
});
export type TokenUsage = z.infer<typeof tokenUsageSchema>;

/** How a turn of the agent ended: `stopped` when someone asked it to, `interrupted` when the server stopped during it. */
export const turnOutcomeSchema = z.enum(['completed', 'stopped', 'failed', 'interrupted']);
export type TurnOutcome = z.infer<typeof turnOutcomeSchema>;

/** A turn of the agent that has ended: how, how long it took and the tokens it used. */
export const turnSchema = tokenUsageSchema.extend({
  outcome: turnOutcomeSchema,
  durationMs: z.number().nonnegative()
});
export type Turn = z.infer<typeof turnSchema>;

/**
 * Where something kept of a thread is among the rest: its messages, the ends of its turns and its tool calls share one order, from 1
 * up, in which the server kept them.
 */
export const seqSchema = z.int().positive();

/** A turn as it is kept with its thread. */
export const threadTurnSchema = turnSchema.extend({ seq: seqSchema });
export type ThreadTurn = z.infer<typeof threadTurnSchema>;
