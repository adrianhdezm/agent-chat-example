import { BookMarkedIcon, LoaderCircleIcon, PlusIcon, XIcon } from 'lucide-react';
import { type KeyboardEvent, useId } from 'react';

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
      {repositories.length > 0 && (
        <ul aria-label="Repositories" className="divide-y rounded-xl border">
          {repositories.map((fullName) => (
            <li key={fullName} className="flex items-center gap-2 py-1 pr-1 pl-3 text-sm">
              <BookMarkedIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{fullName}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove ${fullName}`}
                onClick={() => {
                  onEdit(repositories.filter((name) => name !== fullName));
                }}
              >
                <XIcon />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <Input
          id={id}
          name="repository"
          autoComplete="off"
          spellCheck={false}
          placeholder="owner/name, or an address on github.com"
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
        {error ?? note ?? 'Each new thread gets a copy of its own. They are cloned with the GitHub login of gh.'}
      </p>
    </div>
  );
}
