import type { ReactElement, ReactNode } from 'react';

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from '~/components/ui/alert-dialog';

interface ConfirmDeleteProps {
  /** The button that asks for it. */
  readonly trigger: ReactElement;
  readonly title: string;
  /** What is lost, and what is not. */
  readonly description: ReactNode;
  readonly onConfirm: () => void;
  /** Called when it is asked for, to find out more to say. */
  readonly onAsk?: () => void;
  /** What the button shows. */
  readonly children: ReactNode;
}

/** A button that deletes something for good, once that is confirmed. */
export function ConfirmDelete({ trigger, title, description, onConfirm, onAsk, children }: ConfirmDeleteProps) {
  return (
    <AlertDialog
      onOpenChange={(isOpen) => {
        if (isOpen) {
          onAsk?.();
        }
      }}
    >
      <AlertDialogTrigger render={trigger}>{children}</AlertDialogTrigger>
      {/* What it names may be one long word, such as a link: it wraps, rather than push the buttons out. */}
      <AlertDialogContent className="wrap-anywhere">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          {/* Closes too, unlike `AlertDialogAction`: why a delete failed is said behind the dialog. */}
          <AlertDialogCancel variant="destructive" onClick={onConfirm}>
            Delete
          </AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
