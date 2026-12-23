import { useId } from 'react';

import { HARNESS_NAME, MODELS, harnessIdSchema } from '@cortex/protocol';

import { HarnessIcon } from '~/components/harness-icon';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';
import { Textarea } from '~/components/ui/textarea';
import type { AgentFieldValues } from '~/helpers/agent-form.helper';
import { useAgentList } from '~/state/agent-list/agent-list.context';
import { defaultModelOf, isAvailable } from '~/state/agent-list/agent-list.selectors';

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
            // The other harness has none of the models of this one: the agent starts on the one it runs with.
            onEdit(harness.data === fields.harness ? {} : { harness: harness.data, model: defaultModelOf(harness.data, harnesses) ?? '' });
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
          <SelectGroup>
            {harnessIdSchema.options.map((harness) => (
              <SelectItem key={harness} value={harness}>
                <HarnessIcon harness={harness} className="mt-0.5" />
                {HARNESS_NAME[harness]}
                {!isAvailable({ harness }, harnesses) && <span className="text-muted-foreground"> Not set up</span>}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  );
}

function ModelField({ fields, onEdit }: FieldsProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>Model</Label>
      {/* One for each harness: with other items under it, the select would drop the model it was just given. */}
      <Select
        key={fields.harness}
        name="model"
        value={fields.model}
        onValueChange={(model) => {
          onEdit({ model: model ?? '' });
        }}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue>{fields.model === '' ? 'Pick a model' : fields.model}</SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>
            {MODELS[fields.harness].map((model) => (
              <SelectItem key={model} value={model}>
                {model}
              </SelectItem>
            ))}
          </SelectGroup>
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
      <ModelField fields={fields} onEdit={onEdit} />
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
