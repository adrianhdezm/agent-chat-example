import { EFFORT_NAME, type Effort, MODEL_NAME, type ModelId, type TokenUsage, type Turn } from '@cortex/protocol';

const COMPACT = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

/** A number of tokens in short, as `52.7K`. */
export function formatTokenCount(tokens: number): string {
  return COMPACT.format(tokens);
}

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

/** A turn as its footer sums it up: what it took, and the model that ran it with its effort, when they are known. */
type FootedTurn = Omit<Turn, 'outcome'> & { readonly model?: ModelId | undefined; readonly effort?: Effort | undefined };

/** Which model ran a turn, with what effort, and what it took, each apart, as `Opus 5.5 High`, `12s` and `52.7K tokens in (9.7K cached), 161 out`. */
export function turnStats({ durationMs, model, effort, ...tokens }: FootedTurn): readonly string[] {
  const run = model && (effort === undefined ? MODEL_NAME[model] : `${MODEL_NAME[model]} ${EFFORT_NAME[effort]}`);
  return [run, formatDuration(durationMs), formatTokens(tokens)].filter((part) => part != null);
}
