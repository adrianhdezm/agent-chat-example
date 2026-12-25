import type { KeyboardEvent } from 'react';

import { EFFORTS, EFFORT_NAME, MODEL_NAME } from '@cortex/protocol';

import { ComposerMenuTrigger } from '~/components/composer-menu-trigger';
import { EffortItems } from '~/components/effort-items';
import { ModelItems } from '~/components/model-items';
import { DropdownMenu, DropdownMenuContent, DropdownMenuSeparator } from '~/components/ui/dropdown-menu';
import { usePickedRun } from '~/hooks/use-picked-run';
import { useOpenThread, useOpenThreadActions } from '~/state/open-thread/open-thread.context';
import { hasMessages } from '~/state/open-thread/open-thread.selectors';

const EFFORT_STEP: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1 };

/**
 * What the open thread's next message runs with, by name: the model, one of the harness its agent runs on, and the effort that model
 * works with. Both can be changed at any time, also once the agent is fixed. The next message takes the choice to the server, and the
 * agent goes on with what was said. The menu stays open as one is picked, for the other; up and down go through the models, and left
 * and right change the effort from anywhere in it.
 */
export function RunPicker() {
  const run = usePickedRun();
  const openThread = useOpenThread();
  const { chooseModel, chooseEffort } = useOpenThreadActions();
  if (run === null) {
    return null;
  }
  const { harness, model, effort } = run;

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    const step = EFFORT_STEP[event.key];
    if (step === undefined || effort === null) {
      return;
    }
    event.preventDefault();
    const index = EFFORTS.indexOf(effort) + step;
    const next = EFFORTS[index];
    if (next === undefined) {
      return;
    }
    chooseEffort(next);
    // On an effort, the focus goes along with what is picked.
    const item = event.target instanceof Element ? event.target.closest('[data-efforts]')?.children[index] : undefined;
    if (item instanceof HTMLElement) {
      item.focus();
    }
  };

  return (
    <DropdownMenu>
      <ComposerMenuTrigger label="Model and effort" className="shrink-0">
        <span>{MODEL_NAME[model]}</span>
        {effort !== null && <span className="font-normal text-muted-foreground">{EFFORT_NAME[effort]}</span>}
      </ComposerMenuTrigger>
      <DropdownMenuContent
        side="top"
        sideOffset={8}
        onKeyDown={handleKeyDown}
        className="flex w-85 max-w-(--available-width) flex-col overflow-hidden rounded-xl p-1.5"
      >
        {/* Only the models scroll, so that the effort stays in sight. */}
        <div className="min-h-0 overflow-y-auto">
          <ModelItems key={harness} harness={harness} model={model} onPick={chooseModel} />
        </div>
        <DropdownMenuSeparator className="shrink-0" />
        <EffortItems model={model} effort={effort} onPick={chooseEffort} />
        {hasMessages(openThread) && (
          <>
            <DropdownMenuSeparator className="shrink-0" />
            <p className="px-2.5 py-1.5 text-xs text-muted-foreground">
              Used from your next message on. That message stops any command still running in the thread.
            </p>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
