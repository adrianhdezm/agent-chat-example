import { PlusIcon } from 'lucide-react';
import { type SubmitEvent, useReducer } from 'react';

import { McpServerFields } from '~/components/mcp-server-fields';
import { Alert, AlertDescription } from '~/components/ui/alert';
import { Button } from '~/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '~/components/ui/dialog';
import { useMcpServerForm } from '~/hooks/use-mcp-server-form';
import { t } from '~/i18n/i18n';

function NewMcpServerForm({ onDone }: { readonly onDone: () => void }) {
  const { fields, status, error, edit, submit } = useMcpServerForm();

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
    // Not wider than the dialog, whose grid would grow with a long line, and scrolled in it on a screen that is lower. The space around it is for the rings of what has the focus, which the scrolling would cut off.
    <form onSubmit={handleSubmit} className="-m-1 flex min-h-0 min-w-0 flex-col gap-4 overflow-y-auto p-1">
      <McpServerFields fields={fields} onEdit={edit} />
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

/** The button that makes a new MCP server, in a dialog. A click beside the dialog does not close it: what was written would be lost. */
export function NewMcpServerDialog() {
  const [isOpen, setOpen] = useReducer((_isOpen: boolean, next: boolean) => next, false);
  return (
    <Dialog open={isOpen} onOpenChange={setOpen} disablePointerDismissal>
      <DialogTrigger render={<Button size="sm" />}>
        <PlusIcon /> {t('mcp.new')}
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)] sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('mcp.new')}</DialogTitle>
          <DialogDescription>{t('mcp.newHint')}</DialogDescription>
        </DialogHeader>
        <NewMcpServerForm
          onDone={() => {
            setOpen(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
