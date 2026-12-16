import { describe, expect, it } from 'vitest';

import { formatTurnStats } from '~/lib/turn-stats';

describe('turn-stats', () => {
  it.each([
    [4210, 43_271, 171, '4.2s · 43.3K tokens in, 171 out'],
    [125_000, 1_250_000, 12_040, '2m 5s · 1.3M tokens in, 12K out'],
    [12_400, 950, 6, '12s · 950 tokens in, 6 out'],
    [800, 0, 0, '0.8s']
  ])('sums up a turn of %s ms that read %s tokens and wrote %s', (durationMs, inputTokens, outputTokens, text) => {
    expect(formatTurnStats({ durationMs, inputTokens, outputTokens })).toBe(text);
  });
});
