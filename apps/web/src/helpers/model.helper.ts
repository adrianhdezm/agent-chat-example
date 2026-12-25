import { type Effort, type HarnessId, MODELS, type ModelId } from '@cortex/protocol';

/** What each family of models is for, in the words of its maker, cut short. A family is named in the id of each of its versions. */
const FAMILY_PURPOSE = {
  fable: 'Demanding reasoning, long agentic work',
  opus: 'Long-running coding and knowledge work',
  sonnet: 'Best mix of speed and intelligence',
  haiku: 'Fastest, for small and quick tasks',
  astra: 'Demanding work across code and research',
  sol: 'Everyday coding and writing',
  terra: 'Fast and efficient',
  luna: 'Focused, repeatable tasks'
} as const;

/** What each effort is for. */
export const EFFORT_PURPOSE: Record<Effort, string> = {
  low: 'Quick exchanges and small changes.',
  medium: 'Day-to-day work with a clear scope.',
  high: 'Bug fixes, and work where edge cases matter.',
  xhigh: 'Deeper reasoning that uses more tokens.',
  max: 'Hard problems it works through alone.'
};

/** A model that is the latest of its family, with what the family is for. */
interface LatestModel {
  readonly model: ModelId;
  readonly purpose: string;
}

/** The models of a harness as they are offered: the latest of each family, and the versions before those. */
export function offeredModels(harness: HarnessId): { readonly latest: readonly LatestModel[]; readonly earlier: readonly ModelId[] } {
  const models: readonly ModelId[] = MODELS[harness];
  // The latest of a family is the first in `MODELS`.
  const latest = Object.entries(FAMILY_PURPOSE).flatMap(([family, purpose]) => {
    const model = models.find((id) => id.split('-').includes(family));
    return model === undefined ? [] : [{ model, purpose }];
  });
  return { latest, earlier: models.filter((id) => !latest.some(({ model }) => model === id)) };
}
