import { useId } from 'react';

import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import type { RepositoryFieldValues } from '~/helpers/repository.helper';

interface RepositoryFieldsProps {
  readonly fields: RepositoryFieldValues;
  readonly onEdit: (changes: Partial<RepositoryFieldValues>) => void;
}

const SOURCES = [
  { value: 'github', name: 'GitHub' },
  { value: 'folder', name: 'Local folder' }
] as const satisfies readonly { readonly value: RepositoryFieldValues['from']; readonly name: string }[];

const TEXTS = {
  githubName: { label: 'Repository', placeholder: 'owner/name', hint: 'Uses the GitHub CLI login of the computer Cortex runs on.' },
  parentFolder: {
    label: 'Clone into',
    placeholder: '~/code',
    hint: 'It gets a folder of its own in there. Leave this empty for Cortex’s own data folder.'
  },
  folder: { label: 'Folder', placeholder: '~/code/api', hint: 'Its files, its branches and what you have not committed stay as they are.' }
} as const;

function PathField({ field, fields, onEdit }: RepositoryFieldsProps & { readonly field: keyof typeof TEXTS }) {
  const id = useId();
  const { label, placeholder, hint } = TEXTS[field];
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={field}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        placeholder={placeholder}
        aria-describedby={`${id}-hint`}
        value={fields[field]}
        onChange={(event) => {
          onEdit({ [field]: event.target.value });
        }}
      />
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        {hint}
      </p>
    </div>
  );
}

/** Where a repository to connect comes from, and what says which one. */
export function RepositoryFields({ fields, onEdit }: RepositoryFieldsProps) {
  const id = useId();
  return (
    <>
      <fieldset className="flex flex-wrap gap-x-4 gap-y-2">
        <legend className="mb-2 text-sm font-medium">Connect a repository</legend>
        {SOURCES.map(({ value, name }) => (
          <label key={value} className="flex cursor-pointer items-center gap-2">
            <input
              type="radio"
              name={`${id}-from`}
              value={value}
              checked={fields.from === value}
              onChange={() => {
                onEdit({ from: value });
              }}
              className="size-4 accent-primary"
            />
            {name}
          </label>
        ))}
      </fieldset>
      {fields.from === 'github' ? (
        <>
          <PathField field="githubName" fields={fields} onEdit={onEdit} />
          <PathField field="parentFolder" fields={fields} onEdit={onEdit} />
        </>
      ) : (
        <PathField field="folder" fields={fields} onEdit={onEdit} />
      )}
    </>
  );
}
