import { useId } from 'react';

import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { Textarea } from '~/components/ui/textarea';
import type { EnvironmentFieldValues } from '~/helpers/environment-form.helper';

interface EnvironmentFieldsProps {
  readonly fields: EnvironmentFieldValues;
  readonly onEdit: (changes: Partial<EnvironmentFieldValues>) => void;
  /** Whether the name stays as it is, as that of the default environment does. */
  readonly isNameFixed?: boolean;
}

/** What an environment is called, and what it is for. */
export function EnvironmentFields({ fields, onEdit, isNameFixed = false }: EnvironmentFieldsProps) {
  const id = useId();
  return (
    <>
      {!isNameFixed && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-name`}>Name</Label>
          <Input
            id={`${id}-name`}
            name="name"
            autoComplete="off"
            placeholder="Web shop"
            value={fields.name}
            onChange={(event) => {
              onEdit({ name: event.target.value });
            }}
          />
        </div>
      )}
      <div className="flex min-h-0 flex-col gap-1.5">
        <Label htmlFor={`${id}-description`}>Description</Label>
        <Textarea
          id={`${id}-description`}
          name="description"
          autoComplete="off"
          placeholder="What is worked on here, and what an agent should know about it."
          value={fields.description}
          onChange={(event) => {
            onEdit({ description: event.target.value });
          }}
          className="max-h-[40dvh] min-h-28"
        />
      </div>
    </>
  );
}
