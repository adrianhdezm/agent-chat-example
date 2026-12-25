import { useCallback } from 'react';
import { useBeforeUnload, useBlocker } from 'react-router';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '~/components/ui/alert-dialog';
import { t } from '~/i18n/i18n';

interface UnsavedChangesGuardProps {
  readonly isChanged: boolean;
  /** What was changed. */
  readonly what: 'agent' | 'mcpServer' | 'project' | 'skill';
}

/** Asks before the page is left with changes that are not saved. For the tab itself, the browser asks. */
export function UnsavedChangesGuard({ isChanged, what }: UnsavedChangesGuardProps) {
  const blocker = useBlocker(isChanged);
  useBeforeUnload(
    useCallback(
      (event) => {
        if (isChanged) {
          event.preventDefault();
        }
      },
      [isChanged]
    )
  );

  return (
    <AlertDialog
      open={blocker.state === 'blocked'}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          blocker.reset?.();
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('unsaved.title')}</AlertDialogTitle>
          <AlertDialogDescription>{t(`unsaved.${what}`)}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('unsaved.stay')}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => blocker.proceed?.()}>
            {t('unsaved.leave')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
