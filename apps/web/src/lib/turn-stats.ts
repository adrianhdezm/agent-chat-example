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

type TurnStats = Omit<TurnEnd, 'role' | 'outcome'>;

/** The tokens the model read and wrote. Null for none at all: a gateway may not count them, and a refused request uses none. */
function formatTokens({ inputTokens, cachedInputTokens, outputTokens }: Omit<TurnStats, 'durationMs'>): string | null {
  if (inputTokens === 0 && outputTokens === 0) {
    return null;
  }
  const cached = cachedInputTokens === 0 ? '' : ` (${COMPACT.format(cachedInputTokens)} cached)`;
  return `${COMPACT.format(inputTokens)} tokens in${cached}, ${COMPACT.format(outputTokens)} out`;
}

/** What a turn took, in one line, such as `12s · 52.7K tokens in (9.7K cached), 161 out`. */
export function formatTurnStats({ durationMs, ...tokens }: TurnStats): string {
  const tokenText = formatTokens(tokens);
  return tokenText === null ? formatDuration(durationMs) : `${formatDuration(durationMs)} · ${tokenText}`;
}
