/** How long a turn took: to the tenth of a second under ten seconds, then to the second. */
function formatDuration(durationMs: number): string {
  const seconds = durationMs / 1000;
  if (seconds < 10) {
    return `${seconds.toFixed(1)}s`;
  }
  const whole = Math.round(seconds);
  return whole < 60 ? `${String(whole)}s` : `${String(Math.floor(whole / 60))}m ${String(whole % 60)}s`;
}

/** An estimated cost to the cent, or that it was under one. Null for no cost at all: a gateway may not count it. */
function formatCost(costUsd: number): string | null {
  if (costUsd <= 0) {
    return null;
  }
  return costUsd < 0.01 ? '<$0.01' : `$${costUsd.toFixed(2)}`;
}

/** What a turn took, in one line, such as `12s · $0.03`. */
export function formatTurnStats({ durationMs, costUsd }: { readonly durationMs: number; readonly costUsd: number }): string {
  const cost = formatCost(costUsd);
  return cost === null ? formatDuration(durationMs) : `${formatDuration(durationMs)} · ${cost}`;
}
