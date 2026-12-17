import { PlusIcon } from 'lucide-react';
import { type SubmitEvent, useReducer } from 'react';
import { useNavigate } from 'react-router';

import { EnvironmentFields } from '~/components/environment-fields';
import { Alert, AlertDescription } from '~/components/ui/alert';
import { Button } from '~/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '~/components/ui/dialog';
import { useEnvironmentForm } from '~/hooks/use-environment-form';
import { pathOfEnvironment } from '~/lib/environment-route';

function NewEnvironmentForm() {
  const navigate = useNavigate();
  const { fields, status, error, edit, submit } = useEnvironmentForm(undefined, ({ id }) => {
    // Where the rest is set. The dialog goes with the page it is on.
    void navigate(pathOfEnvironment(id));
  });

  const handleSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    void submit();
  };

  return (
    // Not wider than the dialog, whose grid would grow with a long link in the description.
    <form onSubmit={handleSubmit} className="flex min-h-0 min-w-0 flex-col gap-4">
      <EnvironmentFields fields={fields} onEdit={edit} />
      {error !== null && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className="flex justify-end gap-2">
        <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
        <Button type="submit" disabled={status === 'saving'} focusableWhenDisabled className="aria-disabled:opacity-50">
          Create
        </Button>
      </div>
    </form>
  );
}

/** The button that makes a new environment, in a dialog. A click beside the dialog does not close it: what was written would be lost. */
export function NewEnvironmentDialog() {
  const [isOpen, setOpen] = useReducer((_isOpen: boolean, next: boolean) => next, false);
  return (
    <Dialog open={isOpen} onOpenChange={setOpen} disablePointerDismissal>
      <DialogTrigger render={<Button size="sm" />}>
        <PlusIcon /> New environment
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New environment</DialogTitle>
          <DialogDescription>It gets a folder named after it, which stays as it is when you rename it.</DialogDescription>
        </DialogHeader>
        <NewEnvironmentForm />
      </DialogContent>
    </Dialog>
  );
}
