import { EllipsisIcon, PencilIcon, Trash2Icon } from 'lucide-react';
import { type ReactNode, useReducer, useRef } from 'react';

import { ConfirmDestructive } from '~/components/confirm-destructive';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '~/components/ui/dropdown-menu';
import { SidebarMenuAction } from '~/components/ui/sidebar';
import { t } from '~/i18n/i18n';
import { cn } from '~/lib/utils';

function isDeleteAskedReducer(_isAsked: boolean, next: boolean): boolean {
  return next;
}

interface RowMenuProps {
  /** What the row is of: a thread's title, or a project's name. */
  readonly name: string;
  /** What the dialog asks before it is deleted. */
  readonly question: string;
  /** What is lost with it. */
  readonly loss: string;
  /** While something else has the whole row, as the field its name is changed in. */
  readonly isHidden: boolean;
  readonly onRename: () => void;
  /** Called once deleting it is confirmed. */
  readonly onDelete: () => void;
  /** The items before those two. */
  readonly children?: ReactNode;
}

/**
 * What can be done with a thread or a project, behind three dots at the end of its row: rename it, which the row does, or delete it, once that is
 * confirmed. The dots show while the pointer or the focus is on the row, and always on a narrow screen.
 */
export function RowMenu({ name, question, loss, isHidden, onRename, onDelete, children }: RowMenuProps) {
  const [isDeleteAsked, askDelete] = useReducer(isDeleteAskedReducer, false);
  const dotsRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <SidebarMenuAction
              ref={dotsRef}
              type="button"
              showOnHover
              aria-label={t('common.actionsFor', { name })}
              className={cn(isHidden && 'hidden')}
            />
          }
        >
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-auto">
          {children}
          <DropdownMenuItem onClick={onRename}>
            <PencilIcon />
            {t('common.rename')}
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onClick={() => {
              askDelete(true);
            }}
          >
            <Trash2Icon />
            {t('common.delete')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDestructive
        isAsked={isDeleteAsked}
        onAnswered={() => {
          askDelete(false);
        }}
        focusAfter={dotsRef}
        title={question}
        description={loss}
        onConfirm={onDelete}
      />
    </>
  );
}
