import { ChevronRightIcon } from 'lucide-react';
import { useId, useReducer } from 'react';

import { type HarnessId, MODEL_NAME, type ModelId, isModelOf } from '@cortex/protocol';

import { DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem } from '~/components/ui/dropdown-menu';
import { offeredModels } from '~/helpers/model.helper';
import { t } from '~/i18n/i18n';
import { cn } from '~/lib/utils';

const ITEM_CLASS = 'rounded-lg pr-9 pl-2.5 data-checked:bg-muted *:data-[slot=dropdown-menu-radio-item-indicator]:right-2.5';

function ModelItem({ model, purpose }: { readonly model: ModelId; readonly purpose?: string }) {
  const id = useId();
  return (
    <DropdownMenuRadioItem
      value={model}
      aria-labelledby={`${id}-name`}
      aria-describedby={purpose === undefined ? undefined : `${id}-purpose`}
      className={cn(ITEM_CLASS, 'py-1.5 pointer-coarse:min-h-11')}
    >
      <span className="flex min-w-0 flex-col">
        <span id={`${id}-name`} className="font-medium">
          {MODEL_NAME[model]}
        </span>
        {purpose !== undefined && (
          <span id={`${id}-purpose`} className="text-xs text-muted-foreground">
            {purpose}
          </span>
        )}
      </span>
    </DropdownMenuRadioItem>
  );
}

function foldReducer(isUnfolded: boolean): boolean {
  return !isUnfolded;
}

interface ModelItemsProps {
  readonly harness: HarnessId;
  readonly model: ModelId;
  readonly onPick: (model: ModelId) => void;
}

/** The models of a harness in the menu: the latest of each family with what it is for, and the earlier versions, folded unless one is picked. */
export function ModelItems({ harness, model, onPick }: ModelItemsProps) {
  const id = useId();
  const { latest, earlier } = offeredModels(harness);
  const [isUnfolded, toggle] = useReducer(foldReducer, earlier.includes(model));
  return (
    <DropdownMenuRadioGroup
      aria-labelledby={id}
      value={model}
      onValueChange={(next: unknown) => {
        if (typeof next === 'string' && isModelOf(harness, next)) {
          onPick(next);
        }
      }}
    >
      <div id={id} className="px-2.5 pt-1.5 pb-2 text-xs text-muted-foreground">
        {t('agents.model')}
      </div>
      {latest.map((option) => (
        <ModelItem key={option.model} model={option.model} purpose={option.purpose} />
      ))}
      <DropdownMenuItem
        closeOnClick={false}
        aria-expanded={isUnfolded}
        onClick={toggle}
        className="justify-between rounded-lg px-2.5 py-1.5 text-muted-foreground pointer-coarse:min-h-11"
      >
        {t('run.earlierVersions')}
        <ChevronRightIcon className={cn('transition-transform', isUnfolded && 'rotate-90')} />
      </DropdownMenuItem>
      {isUnfolded && earlier.map((option) => <ModelItem key={option} model={option} />)}
    </DropdownMenuRadioGroup>
  );
}
