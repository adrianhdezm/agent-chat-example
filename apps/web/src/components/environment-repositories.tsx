import { BookMarkedIcon, LoaderCircleIcon, PlusIcon } from 'lucide-react';
import { type KeyboardEvent, useId } from 'react';

import { RemovableList } from '~/components/removable-list';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { useRepositoryCheck } from '~/hooks/use-repository-check';

interface EnvironmentRepositoriesProps {
  /** By their full names. */
  readonly repositories: readonly string[];
  readonly onEdit: (repositories: readonly string[]) => void;
}

/** The GitHub repositories of an environment. One is added only when the account of `gh` can read it. */
export function EnvironmentRepositories({ repositories, onEdit }: EnvironmentRepositoriesProps) {
  const { address, isChecking, error, note, edit, add } = useRepositoryCheck(repositories, (fullName) => {
    onEdit([...repositories, fullName]);
  });
  const id = useId();

  const handleKeyDown = (event: KeyboardEvent): void => {
    // Enter would save the whole form.
    if (event.key === 'Enter') {
      event.preventDefault();
      void add();
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>Repositories</Label>
      <RemovableList
        label="Repositories"
        items={repositories}
        icon={<BookMarkedIcon aria-hidden="true" />}
        onRemove={(fullName) => {
          onEdit(repositories.filter((name) => name !== fullName));
        }}
      />
      <div className="flex gap-2">
        <Input
          id={id}
          name="repository"
          autoComplete="off"
          spellCheck={false}
          placeholder="owner/name, or an address on GitHub"
          value={address}
          aria-invalid={error !== null}
          aria-describedby={`${id}-note`}
          onChange={(event) => {
            edit(event.target.value);
          }}
          onKeyDown={handleKeyDown}
        />
        <Button type="button" variant="outline" disabled={isChecking} focusableWhenDisabled onClick={() => void add()}>
          {isChecking ? <LoaderCircleIcon className="animate-spin" /> : <PlusIcon />} Add
        </Button>
      </div>
      <p
        id={`${id}-note`}
        role={error === null ? undefined : 'alert'}
        className={error === null ? 'text-sm text-muted-foreground' : 'text-sm text-destructive'}
      >
        {error ??
          note ??
          'Each new thread gets a copy of its own. They are cloned with the login of gh, also from a GitHub Enterprise server.'}
      </p>
    </div>
  );
}
