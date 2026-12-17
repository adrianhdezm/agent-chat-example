import { ChevronRightIcon, PlusIcon, XIcon } from 'lucide-react';

import type { EnvironmentVariable } from '@cortex/protocol';

import { Button } from '~/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '~/components/ui/collapsible';
import { Input } from '~/components/ui/input';

const EMPTY: EnvironmentVariable = { name: '', value: '', description: '' };

interface VariableRowProps {
  readonly number: number;
  readonly variable: EnvironmentVariable;
  readonly onEdit: (variable: EnvironmentVariable) => void;
  readonly onRemove: () => void;
}

function VariableRow({ number, variable, onEdit, onRemove }: VariableRowProps) {
  const label = (field: string): string => `${field} of variable ${String(number)}`;
  return (
    <li className="flex items-start gap-2 rounded-lg border p-3">
      <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
        <Input
          aria-label={label('Name')}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="JIRA_PROJECT"
          value={variable.name}
          onChange={(event) => {
            onEdit({ ...variable, name: event.target.value });
          }}
          className="font-mono"
        />
        <Input
          aria-label={label('Value')}
          autoComplete="off"
          spellCheck={false}
          placeholder="ABC"
          value={variable.value}
          onChange={(event) => {
            onEdit({ ...variable, value: event.target.value });
          }}
          className="font-mono"
        />
        <Input
          aria-label={label('Description')}
          autoComplete="off"
          placeholder="Where our tickets are"
          value={variable.description}
          onChange={(event) => {
            onEdit({ ...variable, description: event.target.value });
          }}
          className="sm:col-span-2"
        />
      </div>
      <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${variable.name || label('what is there')}`} onClick={onRemove}>
        <XIcon />
      </Button>
    </li>
  );
}

interface EnvironmentVariablesProps {
  readonly variables: readonly EnvironmentVariable[];
  readonly onEdit: (variables: readonly EnvironmentVariable[]) => void;
}

/** The variables of an environment: one line that says which there are, and opens to change them. */
export function EnvironmentVariables({ variables, onEdit }: EnvironmentVariablesProps) {
  const names = variables.map(({ name }) => name.trim()).filter((name) => name !== '');
  return (
    <Collapsible className="rounded-xl border">
      <CollapsibleTrigger className="group flex w-full items-center gap-3 rounded-xl p-4 text-left hover:bg-muted/50">
        <span className="min-w-0 flex-1 text-sm">
          <span className="block font-medium">Variables</span>
          <span className="block truncate text-muted-foreground">{names.length === 0 ? 'None' : names.join(', ')}</span>
        </span>
        <ChevronRightIcon
          aria-hidden="true"
          className="size-4 text-muted-foreground transition-transform group-data-panel-open:rotate-90"
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-3 px-4 pb-4">
        <p className="text-sm text-muted-foreground">
          References to your tools, such as the project your tickets are in. Agents get the names and descriptions, and their commands the
          values. Keep passwords and tokens out: an agent can print any of them.
        </p>
        {variables.length > 0 && (
          <ul aria-label="Variables" className="flex flex-col gap-3">
            {variables.map((variable, index) => (
              <VariableRow
                key={index}
                number={index + 1}
                variable={variable}
                onEdit={(next) => {
                  onEdit(variables.with(index, next));
                }}
                onRemove={() => {
                  onEdit(variables.toSpliced(index, 1));
                }}
              />
            ))}
          </ul>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => {
            onEdit([...variables, EMPTY]);
          }}
        >
          <PlusIcon /> Add variable
        </Button>
      </CollapsibleContent>
    </Collapsible>
  );
}
