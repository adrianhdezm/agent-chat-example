import { PlusIcon } from 'lucide-react';
import { type SubmitEvent, useReducer, useRef } from 'react';

import { RepositoryFields } from '~/components/repository-fields';
import { Alert, AlertDescription } from '~/components/ui/alert';
import { Button } from '~/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '~/components/ui/dialog';
import { emptyRepositoryFields, toNewRepository } from '~/helpers/repository.helper';
import { useForm } from '~/hooks/use-form';
import { t } from '~/i18n/i18n';
import { showError } from '~/lib/error-toast';
import { useProjectListActions } from '~/state/project-list/project-list.context';

interface ConnectFormProps {
  readonly projectId: string;
  readonly onDone: () => void;
}

function ConnectForm({ projectId, onDone }: ConnectFormProps) {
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

  const save = async (): Promise<void> => {
    const isSaved = await submit();
    // Closed meanwhile, it may be open again for another.
    if (isSaved && formRef.current !== null) {
      onDone();
    }
  };

  const handleSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    void save();
  };

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="flex min-w-0 flex-col gap-4">
      <RepositoryFields fields={fields} onEdit={edit} />
      {error !== null && (
        <Alert variant="destructive">
          <AlertDescription className="wrap-anywhere">{error}</AlertDescription>
        </Alert>
      )}
      <div className="flex justify-end gap-2">
        <DialogClose render={<Button type="button" variant="outline" />}>{t('common.cancel')}</DialogClose>
        <Button type="submit" disabled={isSaving} focusableWhenDisabled className="aria-disabled:opacity-50">
          {isSaving ? t('repositories.connecting') : t('repositories.connectAction')}
        </Button>
      </div>
    </form>
  );
}

/** The button that connects a project to another repository, in a dialog that a click beside it leaves open: what was typed would be lost. */
export function ConnectRepositoryDialog({ projectId }: { readonly projectId: string }) {
  const [isOpen, setOpen] = useReducer((_isOpen: boolean, next: boolean) => next, false);
  return (
    <Dialog open={isOpen} onOpenChange={setOpen} disablePointerDismissal>
      <DialogTrigger render={<Button type="button" />}>
        <PlusIcon />
        {t('repositories.connect')}
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto data-nested-dialog-open:opacity-0 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('repositories.connect')}</DialogTitle>
          <DialogDescription>{t('repositories.connectHint')}</DialogDescription>
        </DialogHeader>
        <ConnectForm
          projectId={projectId}
          onDone={() => {
            setOpen(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
