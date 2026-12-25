import { PlusIcon } from 'lucide-react';
import { type SubmitEvent, useReducer } from 'react';

import { SkillFields } from '~/components/skill-fields';
import { Alert, AlertDescription } from '~/components/ui/alert';
import { Button } from '~/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '~/components/ui/dialog';
import { useSkillForm } from '~/hooks/use-skill-form';
import { t } from '~/i18n/i18n';

function NewSkillForm({ onDone }: { readonly onDone: () => void }) {
  const { fields, status, error, edit, submit } = useSkillForm();

  const create = async (): Promise<void> => {
    const isSaved = await submit();
    if (isSaved) {
      onDone();
    }
  };

  const handleSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    void create();
  };

  return (
    // Not wider than the dialog, whose grid would grow with a long line, and scrolled in it: its files can make it longer than the
    // screen. The space around it is for the rings of what has the focus, which the scrolling would cut off.
    <form onSubmit={handleSubmit} className="-m-1 flex min-h-0 min-w-0 flex-col gap-4 overflow-y-auto p-1">
      <SkillFields fields={fields} onEdit={edit} />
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

/** The button that makes a new skill, in a dialog. A click beside the dialog does not close it: what was written would be lost. */
export function NewSkillDialog() {
  const [isOpen, setOpen] = useReducer((_isOpen: boolean, next: boolean) => next, false);
  return (
    <Dialog open={isOpen} onOpenChange={setOpen} disablePointerDismissal>
      <DialogTrigger render={<Button size="sm" />}>
        <PlusIcon /> {t('skills.new')}
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)] sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('skills.new')}</DialogTitle>
          <DialogDescription>{t('skills.newHint')}</DialogDescription>
        </DialogHeader>
        <NewSkillForm
          onDone={() => {
            setOpen(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
