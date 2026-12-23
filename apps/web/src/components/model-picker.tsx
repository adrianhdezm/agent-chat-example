import { MODELS, isModelOf } from '@cortex/protocol';

import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '~/components/ui/select';
import { usePickedRun } from '~/hooks/use-picked-run';
import { useOpenThreadActions } from '~/state/open-thread/open-thread.context';

/**
 * Which model the open thread's next message runs on, by its name: one of the harness its agent runs on. It can be changed at any
 * time, also once the agent is fixed. The next message takes the choice to the server, and the agent goes on with what was said.
 */
export function ModelPicker() {
  const run = usePickedRun();
  const { chooseModel } = useOpenThreadActions();
  if (run === null) {
    return null;
  }
  const { harness, model } = run;
  return (
    // One for each harness: with other items under it, the select would pick a model by itself.
    <Select
      key={harness}
      value={model}
      onValueChange={(next) => {
        if (next !== null && isModelOf(harness, next)) {
          chooseModel(next);
        }
      }}
    >
      <SelectTrigger
        aria-label="Model"
        className="max-w-56 min-w-0 rounded-full border-transparent px-2 text-muted-foreground hover:bg-muted data-popup-open:bg-muted dark:bg-transparent dark:hover:bg-muted"
      >
        <SelectValue>
          <span className="truncate">{model}</span>
        </SelectValue>
      </SelectTrigger>
      <SelectContent side="top" align="start" sideOffset={8} alignItemWithTrigger={false} className="w-64 rounded-xl p-1.5">
        <SelectGroup className="p-0">
          <SelectLabel className="px-2.5 pt-1.5 pb-2">Model from the next message on</SelectLabel>
          {MODELS[harness].map((option) => (
            <SelectItem key={option} value={option} className="rounded-lg py-2 pr-9 pl-2.5">
              {option}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}
