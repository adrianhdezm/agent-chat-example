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

interface UnsavedChangesGuardProps {
  readonly isChanged: boolean;
  /** What was changed, as "agent". */
  readonly what: string;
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
          <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
          <AlertDialogDescription>Your changes to this {what} will be lost.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Stay</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => blocker.proceed?.()}>
            Leave
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
