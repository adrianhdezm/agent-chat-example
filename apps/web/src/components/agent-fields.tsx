import { useId } from 'react';

import { harnessIdSchema } from '@cortex/protocol';

import { HarnessIcon } from '~/components/harness-icon';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';
import { Textarea } from '~/components/ui/textarea';
import type { AgentFieldValues } from '~/helpers/agent-form.helper';
import { HARNESS_NAME } from '~/helpers/harness.helper';
import { useAgentList } from '~/state/agent-list/agent-list.context';
import { isAvailable } from '~/state/agent-list/agent-list.selectors';

interface FieldsProps {
  readonly fields: AgentFieldValues;
  readonly onEdit: (changes: Partial<AgentFieldValues>) => void;
}

function HarnessField({ fields, onEdit }: FieldsProps) {
  const { harnesses } = useAgentList();
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>Runs on</Label>
      <Select
        name="harness"
        value={fields.harness}
        onValueChange={(next) => {
          const harness = harnessIdSchema.safeParse(next);
          if (harness.success) {
            onEdit({ harness: harness.data });
          }
        }}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue>
            <HarnessIcon harness={fields.harness} />
            {HARNESS_NAME[fields.harness]}
          </SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          {harnessIdSchema.options.map((harness) => (
            <SelectItem key={harness} value={harness}>
              <HarnessIcon harness={harness} className="mt-0.5" />
              {HARNESS_NAME[harness]}
              {!isAvailable({ harness }, harnesses) && <span className="text-muted-foreground"> Not set up</span>}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** What makes up an agent, to be filled in. */
export function AgentFields({ fields, onEdit }: FieldsProps) {
  const id = useId();
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-name`}>Name</Label>
          <Input
            id={`${id}-name`}
            name="name"
            autoComplete="off"
            placeholder="Release writer"
            value={fields.name}
            onChange={(event) => {
              onEdit({ name: event.target.value });
            }}
          />
        </div>
        <HarnessField fields={fields} onEdit={onEdit} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-model`}>Model</Label>
        <Input
          id={`${id}-model`}
          name="model"
          autoComplete="off"
          spellCheck={false}
          placeholder={`${HARNESS_NAME[fields.harness]}'s default`}
          value={fields.model}
          onChange={(event) => {
            onEdit({ model: event.target.value });
          }}
        />
      </div>
      <div className="flex min-h-0 flex-col gap-1.5">
        <Label htmlFor={`${id}-instructions`}>Instructions</Label>
        <Textarea
          id={`${id}-instructions`}
          name="instructions"
          autoComplete="off"
          placeholder="You write release notes. Keep them short, and group them by what changed for the reader."
          value={fields.instructions}
          onChange={(event) => {
            onEdit({ instructions: event.target.value });
          }}
          className="max-h-[40dvh] min-h-40"
        />
      </div>
    </>
  );
}
