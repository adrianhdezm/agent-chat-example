import type { Effort, ModelId, TokenUsage, Turn } from '@cortex/protocol';

import { formatRun } from '~/helpers/run.helper';
import { formatNumber } from '~/i18n/format';
import { t } from '~/i18n/i18n';

/** A number of tokens in short, as `52.7K`. */
export function formatTokenCount(tokens: number): string {
  return formatNumber(tokens, { notation: 'compact', maximumFractionDigits: 1 });
}

/** How long a turn took: to the tenth of a second under ten seconds, then to the second. */
function formatDuration(durationMs: number): string {
  const seconds = durationMs / 1000;
  if (seconds < 10) {
    return t('usage.seconds', { seconds: formatNumber(seconds, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) });
  }
  const whole = Math.round(seconds);
  return whole < 60
    ? t('usage.seconds', { seconds: String(whole) })
    : t('usage.minutes', { minutes: String(Math.floor(whole / 60)), seconds: String(whole % 60) });
}

/** The tokens the model read and wrote. Null for none at all: a gateway may not count them, and a refused request uses none. */
export function formatTokens({ inputTokens, cachedInputTokens, outputTokens }: TokenUsage): string | null {
  if (inputTokens === 0 && outputTokens === 0) {
    return null;
  }
  const [input, output] = [formatTokenCount(inputTokens), formatTokenCount(outputTokens)];
  return cachedInputTokens === 0
    ? t('usage.tokens', { input, output })
    : t('usage.tokensCached', { input, cached: formatTokenCount(cachedInputTokens), output });
}

/** A turn as its footer sums it up: what it took, and the model that ran it with its effort, when they are known. */
type FootedTurn = Omit<Turn, 'outcome'> & { readonly model?: ModelId | undefined; readonly effort?: Effort | undefined };

/**
 * Which model ran a turn, with what effort, and what it took, in one line, such as
 * `Opus 5.5 · High · 12s · 52.7K tokens in (9.7K cached), 161 out`. Without the model for a turn nobody knows it of, and
 * without the effort for a model that takes none.
 */
export function formatTurnStats({ durationMs, model, effort, ...tokens }: FootedTurn): string {
  return [model && formatRun({ model, effort: effort ?? null }), formatDuration(durationMs), formatTokens(tokens)]
    .filter((part) => part != null)
    .join(' · ');
}
