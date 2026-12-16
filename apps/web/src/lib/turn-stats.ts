import type { TurnEnd } from '~/lib/open-thread';

const COMPACT = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

/** How long a turn took: to the tenth of a second under ten seconds, then to the second. */
function formatDuration(durationMs: number): string {
  const seconds = durationMs / 1000;
  if (seconds < 10) {
    return `${seconds.toFixed(1)}s`;
  }
  const whole = Math.round(seconds);
  return whole < 60 ? `${String(whole)}s` : `${String(Math.floor(whole / 60))}m ${String(whole % 60)}s`;
}

/** The tokens the model read and wrote. Null for none at all: a gateway may not count them, and a refused request uses none. */
function formatTokens(inputTokens: number, outputTokens: number): string | null {
  if (inputTokens === 0 && outputTokens === 0) {
    return null;
  }
  return `${COMPACT.format(inputTokens)} tokens in, ${COMPACT.format(outputTokens)} out`;
}

/** What a turn took, in one line, such as `12s · 43.3K tokens in, 171 out`. */
export function formatTurnStats({ durationMs, inputTokens, outputTokens }: Omit<TurnEnd, 'role' | 'outcome'>): string {
  const tokens = formatTokens(inputTokens, outputTokens);
  return tokens === null ? formatDuration(durationMs) : `${formatDuration(durationMs)} · ${tokens}`;
}
