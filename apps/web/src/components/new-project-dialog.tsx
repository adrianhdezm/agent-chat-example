import { PlusIcon } from 'lucide-react';
import { type SubmitEvent, useId, useReducer } from 'react';

import { MAX_PROJECT_NAME_LENGTH } from '@cortex/protocol';

import { Alert, AlertDescription } from '~/components/ui/alert';
import { Button } from '~/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '~/components/ui/dialog';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { SidebarGroupAction } from '~/components/ui/sidebar';
import { useForm } from '~/hooks/use-form';
import { t } from '~/i18n/i18n';
import { useProjectListActions } from '~/state/project-list/project-list.context';

const emptyFields = { name: '' };

function NewProjectForm({ onDone }: { readonly onDone: () => void }) {
  const { create } = useProjectListActions();
  const nameId = useId();
  const { fields, status, error, edit, submit } = useForm(emptyFields, async ({ name }) => {
    if (name.trim() === '') {
      return t('projects.nameError');
    }
    const result = await create({ name: name.trim() });
    return result.ok ? undefined : result.message;
  });

  const save = async (): Promise<void> => {
    const isSaved = await submit();
    if (isSaved) {
      onDone();
    }
  };

  const handleSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    void save();
  };

  return (
    <form onSubmit={handleSubmit} className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor={nameId}>{t('common.name')}</Label>
        <Input
          id={nameId}
          name="name"
          autoComplete="off"
          maxLength={MAX_PROJECT_NAME_LENGTH}
          value={fields.name}
          onChange={(event) => {
            edit({ name: event.target.value });
          }}
        />
      </div>
      {error !== null && (
        <Alert variant="destructive">
          <AlertDescription className="wrap-anywhere">{error}</AlertDescription>
        </Alert>
      )}
      <div className="flex justify-end gap-2">
        <DialogClose render={<Button type="button" variant="outline" />}>{t('common.cancel')}</DialogClose>
        <Button type="submit" disabled={status === 'saving'} focusableWhenDisabled className="aria-disabled:opacity-50">
          {t('common.create')}
        </Button>
      </div>
    </form>
  );
}

/** The button beside the sidebar's "Projects" that makes a new one, in a dialog. */
export function NewProjectDialog() {
  const [isOpen, setOpen] = useReducer((_isOpen: boolean, next: boolean) => next, false);
  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      <DialogTrigger render={<SidebarGroupAction type="button" aria-label={t('projects.new')} />}>
        <PlusIcon />
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('projects.new')}</DialogTitle>
          <DialogDescription>{t('projects.newHint')}</DialogDescription>
        </DialogHeader>
        <NewProjectForm
          onDone={() => {
            setOpen(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
