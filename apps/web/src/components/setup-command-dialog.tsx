import { TerminalIcon } from 'lucide-react';
import { type SubmitEvent, useId, useReducer } from 'react';

import type { Repository } from '@cortex/protocol';

import { Alert, AlertDescription } from '~/components/ui/alert';
import { Button } from '~/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '~/components/ui/dialog';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { useForm } from '~/hooks/use-form';
import { t } from '~/i18n/i18n';
import { useProjectListActions } from '~/state/project-list/project-list.context';

interface SetupCommandProps {
  readonly projectId: string;
  readonly repository: Repository;
}

function SetupCommandForm({ projectId, repository, onDone }: SetupCommandProps & { readonly onDone: () => void }) {
  const { updateRepository } = useProjectListActions();
  const id = useId();
  const { fields, status, error, edit, submit } = useForm({ setupCommand: repository.setupCommand ?? '' }, async ({ setupCommand }) => {
    const result = await updateRepository(projectId, repository.id, { setupCommand: setupCommand.trim() });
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
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={id}>{t('repositories.setup.command')}</Label>
        <Input
          id={id}
          name="setupCommand"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="pnpm install"
          aria-describedby={`${id}-hint`}
          value={fields.setupCommand}
          onChange={(event) => {
            edit({ setupCommand: event.target.value });
          }}
        />
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {t('repositories.setup.commandHint')}
        </p>
      </div>
      {error !== null && (
        <Alert variant="destructive">
          <AlertDescription className="wrap-anywhere">{error}</AlertDescription>
        </Alert>
      )}
      <div className="flex justify-end gap-2">
        <DialogClose render={<Button type="button" variant="outline" />}>{t('common.cancel')}</DialogClose>
        <Button type="submit" disabled={status === 'saving'} focusableWhenDisabled className="aria-disabled:opacity-50">
          {t('common.save')}
        </Button>
      </div>
    </form>
  );
}

/** What sets the worktrees of a repository up, as a button that opens a dialog to change it. */
export function SetupCommandDialog({ projectId, repository }: SetupCommandProps) {
  const [isOpen, setOpen] = useReducer((_isOpen: boolean, next: boolean) => next, false);
  const { name, setupCommand } = repository;
  return (
    <Dialog open={isOpen} onOpenChange={setOpen} disablePointerDismissal>
      <DialogTrigger
        render={
          <Button
            type="button"
            size="xs"
            variant="ghost"
            aria-label={
              setupCommand === null
                ? t('repositories.setup.addTo', { name })
                : t('repositories.setup.change', { name, command: setupCommand })
            }
            className="mt-0.5 -ml-2 max-w-full justify-start font-normal text-muted-foreground"
          />
        }
      >
        <TerminalIcon />
        <span className={setupCommand === null ? '' : 'truncate font-mono'}>{setupCommand ?? t('repositories.setup.add')}</span>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="pr-8 leading-tight wrap-anywhere">{t('repositories.setup.of', { name })}</DialogTitle>
          <DialogDescription>{t('repositories.setup.hint')}</DialogDescription>
        </DialogHeader>
        <SetupCommandForm
          projectId={projectId}
          repository={repository}
          onDone={() => {
            setOpen(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
