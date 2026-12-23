import { EFFORTS, effortSchema } from '@cortex/protocol';

import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '~/components/ui/select';
import { usePickedRun } from '~/hooks/use-picked-run';
import { useOpenThreadActions } from '~/state/open-thread/open-thread.context';

/**
 * The effort the model of the open thread's next message works with. It can be changed at any time, as the model beside it, and the
 * next message takes the choice to the server. Not there for a model that takes none.
 */
export function EffortPicker() {
  const picked = usePickedRun()?.effort ?? null;
  const { chooseEffort } = useOpenThreadActions();
  if (picked === null) {
    return null;
  }
  return (
    <Select
      value={picked}
      onValueChange={(next) => {
        const effort = effortSchema.safeParse(next);
        if (effort.success) {
          chooseEffort(effort.data);
        }
      }}
    >
      <SelectTrigger
        aria-label="Effort"
        className="min-w-0 rounded-full border-transparent px-2 text-muted-foreground hover:bg-muted data-popup-open:bg-muted dark:bg-transparent dark:hover:bg-muted"
      >
        <SelectValue>
          <span className="truncate">{picked}</span>
        </SelectValue>
      </SelectTrigger>
      <SelectContent side="top" align="start" sideOffset={8} alignItemWithTrigger={false} className="w-64 rounded-xl p-1.5">
        <SelectGroup className="p-0">
          <SelectLabel className="px-2.5 pt-1.5 pb-2">Effort from the next message on</SelectLabel>
          {EFFORTS.map((effort) => (
            <SelectItem key={effort} value={effort} className="rounded-lg py-2 pr-9 pl-2.5">
              {effort}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}
