import { useId } from 'react';

import { FolderDialog } from '~/components/folder-dialog';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { type RepositoryFieldValues, isWholePath } from '~/helpers/repository.helper';
import { t } from '~/i18n/i18n';

interface RepositoryFieldsProps {
  readonly fields: RepositoryFieldValues;
  readonly onEdit: (changes: Partial<RepositoryFieldValues>) => void;
}

const SOURCES = [
  { value: 'github', name: 'repositories.fromGithub' },
  { value: 'folder', name: 'repositories.fromFolder' }
] as const satisfies readonly { readonly value: RepositoryFieldValues['from']; readonly name: string }[];

const PLACEHOLDER = {
  githubName: 'owner/name',
  parentFolder: '~/code',
  setupCommand: 'pnpm install',
  folder: '~/code/api'
} as const;

function TextField({ field, fields, onEdit }: RepositoryFieldsProps & { readonly field: keyof typeof PLACEHOLDER }) {
  const id = useId();
  const label = t(`repositories.fields.${field}.label`);
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          name={field}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder={PLACEHOLDER[field]}
          aria-describedby={`${id}-hint`}
          value={fields[field]}
          onChange={(event) => {
            onEdit({ [field]: event.target.value });
          }}
        />
        {(field === 'folder' || field === 'parentFolder') && (
          <FolderDialog
            label={label}
            start={isWholePath(fields[field].trim()) ? fields[field].trim() : '~'}
            onChoose={(folder) => {
              onEdit({ [field]: folder });
            }}
          />
        )}
      </div>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        {t(`repositories.fields.${field}.hint`)}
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
        <legend className="mb-2 text-sm font-medium">{t('repositories.where')}</legend>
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
            {t(name)}
          </label>
        ))}
      </fieldset>
      {fields.from === 'github' ? (
        <>
          <TextField field="githubName" fields={fields} onEdit={onEdit} />
          <TextField field="parentFolder" fields={fields} onEdit={onEdit} />
        </>
      ) : (
        <TextField field="folder" fields={fields} onEdit={onEdit} />
      )}
      <TextField field="setupCommand" fields={fields} onEdit={onEdit} />
    </>
  );
}
