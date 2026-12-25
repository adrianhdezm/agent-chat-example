import { useId } from 'react';

import type { SkillInvoker } from '@cortex/protocol';

import { FieldHelp } from '~/components/field-help';
import { SkillFilesField } from '~/components/skill-files-field';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { Textarea } from '~/components/ui/textarea';
import type { SkillFieldValues } from '~/helpers/skill-form.helper';

interface SkillFieldsProps {
  readonly fields: SkillFieldValues;
  readonly onEdit: (changes: Partial<SkillFieldValues>) => void;
}

const INVOKERS = [
  { value: 'anyone', name: 'You or the agent', hint: null },
  {
    value: 'user',
    name: 'Only you',
    hint: 'The agent never starts it unasked.'
  },
  { value: 'agent', name: 'Only the agent', hint: 'It is not in the / menu.' }
] as const satisfies readonly { readonly value: SkillInvoker; readonly name: string; readonly hint: string | null }[];

/** Who can start the skill: one of three, each with what it means. */
function InvokerField({ invocableBy, onEdit }: Pick<SkillFieldValues, 'invocableBy'> & Pick<SkillFieldsProps, 'onEdit'>) {
  const id = useId();
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">Who can start it</legend>
      {INVOKERS.map(({ value, name, hint }) => (
        // Named by its first line alone, with the second as its description.
        <label key={value} className="grid cursor-pointer grid-cols-[auto_minmax(0,1fr)] gap-x-3">
          <input
            type="radio"
            // Its own in each form: a page can have two.
            name={`${id}-invocableBy`}
            value={value}
            checked={invocableBy === value}
            onChange={() => {
              onEdit({ invocableBy: value });
            }}
            aria-labelledby={`${id}-${value}-name`}
            aria-describedby={hint === null ? undefined : `${id}-${value}-hint`}
            className="mt-0.5 size-4 accent-primary"
          />
          <span id={`${id}-${value}-name`} className="text-sm">
            {name}
          </span>
          {hint !== null && (
            <span id={`${id}-${value}-hint`} className="col-start-2 text-sm text-muted-foreground">
              {hint}
            </span>
          )}
        </label>
      ))}
    </fieldset>
  );
}

/** What makes up a skill, to be filled in. */
export function SkillFields({ fields, onEdit }: SkillFieldsProps) {
  const id = useId();
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-name`}>Name</Label>
        <Input
          id={`${id}-name`}
          name="name"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="release-notes"
          aria-describedby={`${id}-name-hint`}
          value={fields.name}
          onChange={(event) => {
            onEdit({ name: event.target.value });
          }}
          className="font-mono"
        />
        <p id={`${id}-name-hint`} className="text-sm text-muted-foreground">
          Lowercase letters, digits and hyphens.
        </p>
      </div>
      <InvokerField invocableBy={fields.invocableBy} onEdit={onEdit} />
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-1">
          <Label htmlFor={`${id}-description`}>Description</Label>
          <FieldHelp about="the description">
            What the skill does and when to use it. An agent reads this first, and the rest only once it uses the skill.
          </FieldHelp>
        </div>
        <Textarea
          id={`${id}-description`}
          name="description"
          autoComplete="off"
          placeholder="Writes release notes from the commits since the last tag. Use it when a release is cut."
          value={fields.description}
          onChange={(event) => {
            onEdit({ description: event.target.value });
          }}
          className="max-h-[20dvh] min-h-16"
        />
      </div>
      <div className="flex min-h-0 flex-col gap-1.5">
        <Label htmlFor={`${id}-instructions`}>Instructions</Label>
        <Textarea
          id={`${id}-instructions`}
          name="instructions"
          autoComplete="off"
          placeholder={'# Release notes\n\n1. List the commits since the last tag.\n2. Group them by what changed for the reader.'}
          value={fields.instructions}
          onChange={(event) => {
            onEdit({ instructions: event.target.value });
          }}
          className="max-h-[50dvh] min-h-48 font-mono"
        />
      </div>
      <SkillFilesField
        files={fields.files}
        onEdit={(files) => {
          onEdit({ files });
        }}
      />
    </>
  );
}
