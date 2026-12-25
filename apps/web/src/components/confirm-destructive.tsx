import type { ReactElement, ReactNode, RefObject } from 'react';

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
import { t } from '~/i18n/i18n';

/** A button of its own asks for it. */
interface AskedByButton {
  /** The button that asks for it. */
  readonly trigger: ReactElement;
  /** What the button shows. */
  readonly children: ReactNode;
}

/** Something that is gone once it has asked does, as the item of a menu. */
interface AskedFromOutside {
  readonly isAsked: boolean;
  /** Called when it is answered, either way. */
  readonly onAnswered: () => void;
  /** What has the focus again after it: what asked is no longer there. */
  readonly focusAfter: RefObject<HTMLElement | null>;
}

type ConfirmDestructiveProps = (AskedByButton | AskedFromOutside) & {
  readonly title: string;
  /** What is lost, and what is not. */
  readonly description: ReactNode;
  /** What the button that confirms it says. */
  readonly action?: string;
  readonly onConfirm: () => void;
};

/** What takes something away, as deleting does, once that is confirmed: a button, or what another control asks for. */
export function ConfirmDestructive({ title, description, action = t('common.delete'), onConfirm, ...asking }: ConfirmDestructiveProps) {
  const handleOpenChange = (isOpen: boolean): void => {
    if (!isOpen && 'onAnswered' in asking) {
      asking.onAnswered();
    }
  };
  const dialog = 'trigger' in asking ? {} : { open: asking.isAsked, onOpenChange: handleOpenChange };
  return (
    <AlertDialog {...dialog}>
      {'trigger' in asking && <AlertDialogTrigger render={asking.trigger}>{asking.children}</AlertDialogTrigger>}
      {/* What it names may be one long word, such as a link: it wraps, rather than push the buttons out. */}
      <AlertDialogContent className="wrap-anywhere" {...('trigger' in asking ? {} : { finalFocus: asking.focusAfter })}>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
          {/* Closes too, unlike `AlertDialogAction`: why it failed is said in a toast. */}
          <AlertDialogCancel variant="destructive" onClick={onConfirm}>
            {action}
          </AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
