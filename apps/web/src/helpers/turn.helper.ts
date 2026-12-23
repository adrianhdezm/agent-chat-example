import type { TokenUsage, Turn } from '@cortex/protocol';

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
export function formatTokens({ inputTokens, cachedInputTokens, outputTokens }: TokenUsage): string | null {
  if (inputTokens === 0 && outputTokens === 0) {
    return null;
  }
  const cached = cachedInputTokens === 0 ? '' : ` (${COMPACT.format(cachedInputTokens)} cached)`;
  return `${COMPACT.format(inputTokens)} tokens in${cached}, ${COMPACT.format(outputTokens)} out`;
}

/** A turn as its footer sums it up: what it took, and the model that ran it when that is known. */
type FootedTurn = Omit<Turn, 'outcome'> & { readonly model?: string | undefined };

/**
 * Which model ran a turn and what it took, in one line, such as `claude-opus-5-5 · 12s · 52.7K tokens in (9.7K cached), 161 out`.
 * Without the model for a turn nobody knows it of.
 */
export function formatTurnStats({ durationMs, model, ...tokens }: FootedTurn): string {
  return [model, formatDuration(durationMs), formatTokens(tokens)].filter((part) => part != null).join(' · ');
}
