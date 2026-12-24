import { type SubmitEvent, useRef } from 'react';

import type { Project } from '@cortex/protocol';

import { RepositoryFields } from '~/components/repository-fields';
import { RepositoryItem } from '~/components/repository-item';
import { Alert, AlertDescription } from '~/components/ui/alert';
import { Button } from '~/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import { emptyRepositoryFields, toNewRepository } from '~/helpers/repository.helper';
import { useForm } from '~/hooks/use-form';
import { showError } from '~/lib/error-toast';
import { useProjectListActions } from '~/state/project-list/project-list.context';

function ConnectForm({ projectId }: { readonly projectId: string }) {
  const { connectRepository } = useProjectListActions();
  const formRef = useRef<HTMLFormElement>(null);
  const { fields, status, error, edit, submit } = useForm(emptyRepositoryFields, async (given) => {
    const input = toNewRepository(given);
    if (typeof input === 'string') {
      return input;
    }
    const result = await connectRepository(projectId, input);
    if (result.ok) {
      return undefined;
    }
    if (formRef.current === null) {
      // The dialog was closed meanwhile, and nothing else would say it.
      showError(result.message);
    }
    return result.message;
  });
  const isSaving = status === 'saving';

  const handleSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    void submit();
  };

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="flex min-w-0 flex-col gap-4 border-t pt-4">
      <RepositoryFields fields={fields} onEdit={edit} />
      {error !== null && (
        <Alert variant="destructive">
          <AlertDescription className="wrap-anywhere">{error}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" disabled={isSaving} focusableWhenDisabled className="self-end aria-disabled:opacity-50">
        {isSaving ? 'Connecting…' : 'Connect'}
      </Button>
    </form>
  );
}

interface RepositoriesDialogProps {
  readonly project: Project;
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  /** What has the focus once it closes: what opened it is gone by then. */
  readonly focusAfter: () => HTMLElement | null;
}

/** The repositories a project is connected to, and a form that connects another. */
export function RepositoriesDialog({ project, isOpen, onOpenChange, focusAfter }: RepositoriesDialogProps) {
  const { id, name, repositories } = project;
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent finalFocus={focusAfter} className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="pr-8 leading-tight wrap-anywhere">Repositories of {name}</DialogTitle>
          <DialogDescription>
            Each new thread gets a worktree of all of them, at the latest of the branch shown. Disconnecting one leaves its folder as it is.
          </DialogDescription>
        </DialogHeader>
        {repositories.length > 0 && (
          <ul aria-label="Repositories" className="flex min-w-0 flex-col gap-1">
            {repositories.map((repository) => (
              <RepositoryItem key={repository.id} projectId={id} repository={repository} />
            ))}
          </ul>
        )}
        <ConnectForm projectId={id} />
      </DialogContent>
    </Dialog>
  );
}
