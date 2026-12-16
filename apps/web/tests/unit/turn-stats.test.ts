import { describe, expect, it } from 'vitest';

import { formatTurnStats } from '~/lib/turn-stats';

describe('turn-stats', () => {
  it.each([
    [4210, 0.031, '4.2s · $0.03'],
    [12_400, 0.004, '12s · <$0.01'],
    [125_000, 1.5, '2m 5s · $1.50'],
    [800, 0, '0.8s']
  ])('says a turn of %s ms that cost $%s took %s', (durationMs, costUsd, text) => {
    expect(formatTurnStats({ durationMs, costUsd })).toBe(text);
  });
});
