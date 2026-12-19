import { describe, expect, it } from 'vitest';

import { formatTurnStats } from '~/helpers/turn.helper';

describe('turn.helper', () => {
  it.each([
    [
      { durationMs: 4210, inputTokens: 52_700, cachedInputTokens: 9_678, outputTokens: 161 },
      '4.2s · 52.7K tokens in (9.7K cached), 161 out'
    ],
    [
      { durationMs: 125_000, inputTokens: 1_250_000, cachedInputTokens: 1_200_000, outputTokens: 12_040 },
      '2m 5s · 1.3M tokens in (1.2M cached), 12K out'
    ],
    [{ durationMs: 12_400, inputTokens: 950, cachedInputTokens: 0, outputTokens: 6 }, '12s · 950 tokens in, 6 out'],
    [{ durationMs: 800, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 }, '0.8s']
  ])('sums up a turn that took %o as %s', (turn, text) => {
    expect(formatTurnStats(turn)).toBe(text);
  });
});
