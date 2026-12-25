import { type HarnessId, MODELS, type ModelId } from '@cortex/protocol';

import { t } from '~/i18n/i18n';

/** The families of models, in the order they are offered. A family is named in the id of each of its versions. */
const FAMILIES = ['fable', 'opus', 'sonnet', 'haiku', 'astra', 'sol', 'terra', 'luna'] as const;

/** A model that is the latest of its family, with what the family is for. */
interface LatestModel {
  readonly model: ModelId;
  readonly purpose: string;
}

/** The models of a harness as they are offered: the latest of each family, and the versions before those. */
export function offeredModels(harness: HarnessId): { readonly latest: readonly LatestModel[]; readonly earlier: readonly ModelId[] } {
  const models: readonly ModelId[] = MODELS[harness];
  // The latest of a family is the first in `MODELS`.
  const latest = FAMILIES.flatMap((family) => {
    const model = models.find((id) => id.split('-').includes(family));
    return model === undefined ? [] : [{ model, purpose: t(`run.familyPurpose.${family}`) }];
  });
  return { latest, earlier: models.filter((id) => !latest.some(({ model }) => model === id)) };
}
