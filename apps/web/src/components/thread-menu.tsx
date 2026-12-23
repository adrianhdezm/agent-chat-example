import { EllipsisIcon, PencilIcon, Trash2Icon } from 'lucide-react';
import { useReducer, useRef } from 'react';

import type { Thread } from '@cortex/protocol';

import { ConfirmDestructive } from '~/components/confirm-destructive';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '~/components/ui/dropdown-menu';
import { SidebarMenuAction } from '~/components/ui/sidebar';
import { cn } from '~/lib/utils';

function isDeleteAskedReducer(_isAsked: boolean, next: boolean): boolean {
  return next;
}

interface ThreadMenuProps {
  readonly thread: Thread;
  /** While something else has the whole row, as the field its title is changed in. */
  readonly isHidden: boolean;
  readonly onRename: () => void;
  /** Called once deleting it is confirmed. */
  readonly onDelete: () => void;
}

/**
 * What can be done with a thread, behind three dots at the end of its row: rename it, which the row does, or delete it, once that is
 * confirmed. The dots show while the pointer or the focus is on the row, and always on a narrow screen.
 */
export function ThreadMenu({ thread, isHidden, onRename, onDelete }: ThreadMenuProps) {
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
              aria-label={`Actions for ${thread.title}`}
              className={cn(isHidden && 'hidden')}
            />
          }
        >
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-auto">
          <DropdownMenuItem onClick={onRename}>
            <PencilIcon />
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onClick={() => {
              askDelete(true);
            }}
          >
            <Trash2Icon />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDestructive
        isAsked={isDeleteAsked}
        onAnswered={() => {
          askDelete(false);
        }}
        focusAfter={dotsRef}
        title="Delete this thread?"
        description={`“${thread.title}”, all that was said in it and the files its agent made will be gone for good.`}
        onConfirm={onDelete}
      />
    </>
  );
}
