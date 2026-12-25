import { useId } from 'react';

import { EFFORTS, type Effort, MODEL_EFFORT, MODEL_NAME, type ModelId, effortSchema } from '@cortex/protocol';

import { DropdownMenuRadioGroup, DropdownMenuRadioItem } from '~/components/ui/dropdown-menu';
import { t } from '~/i18n/i18n';

interface EffortItemsProps {
  readonly model: ModelId;
  /** The one the model works with; null when it takes none. */
  readonly effort: Effort | null;
  readonly onPick: (effort: Effort) => void;
}

/** The efforts in the menu of the model, from least to most, with a dot under the model's own; or that the model takes none. */
export function EffortItems({ model, effort, onPick }: EffortItemsProps) {
  const id = useId();
  const own = MODEL_EFFORT[model];
  if (effort === null || own === null) {
    return <p className="px-2.5 py-2 text-xs text-muted-foreground">{t('run.noEffortLevels', { model: MODEL_NAME[model] })}</p>;
  }
  return (
    <div className="flex flex-col gap-2 px-2.5 pt-2 pb-1.5 text-xs text-muted-foreground">
      <span id={`${id}-label`}>{t('agents.effort')}</span>
      <DropdownMenuRadioGroup
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-purpose`}
        data-efforts=""
        value={effort}
        onValueChange={(next: unknown) => {
          const picked = effortSchema.safeParse(next);
          if (picked.success) {
            onPick(picked.data);
          }
        }}
        className="flex rounded-lg bg-muted p-0.5"
      >
        {EFFORTS.map((option) => (
          <DropdownMenuRadioItem
            key={option}
            value={option}
            aria-label={t(`run.effort.${option}`)}
            // Which one is picked shows as the raised one: there is no room for a check mark.
            className="h-8 flex-1 justify-center px-0 text-xs font-medium text-muted-foreground focus:bg-foreground/5 *:data-[slot=dropdown-menu-radio-item-indicator]:hidden pointer-coarse:h-10 data-checked:bg-background data-checked:text-foreground data-checked:shadow-sm dark:data-checked:bg-input"
          >
            {t(`run.shortEffort.${option}`)}
            {option === own && <span aria-hidden="true" className="absolute bottom-1 size-1 rounded-full bg-foreground" />}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
      <p id={`${id}-purpose`}>
        {t(`run.effortPurpose.${effort}`)}{' '}
        {effort === own
          ? t('run.isDefault', { model: MODEL_NAME[model] })
          : t('run.otherDefault', { model: MODEL_NAME[model], effort: t(`run.effort.${own}`) })}
      </p>
    </div>
  );
}
