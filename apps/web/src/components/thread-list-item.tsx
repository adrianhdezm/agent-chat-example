import { useCallback, useReducer, useRef } from 'react';

import type { Thread, ThreadStatus } from '@cortex/protocol';

import { ThreadMenu } from '~/components/thread-menu';
import { ThreadStatusDot } from '~/components/thread-status-dot';
import { ThreadTitleInput } from '~/components/thread-title-input';
import { SidebarMenuButton, SidebarMenuItem, useSidebar } from '~/components/ui/sidebar';
import { cn } from '~/lib/utils';
import { useOpenThreadActions, useOpenThreadSummary } from '~/state/open-thread/open-thread.context';
import { useThreadListActions } from '~/state/thread-list/thread-list.context';

const STATUS_TEXT: Record<ThreadStatus, string> = {
  working: 'The agent is working',
  finished: 'Finished since you last looked',
  waiting: 'Waiting for you'
};

function isRenamingReducer(_isRenaming: boolean, next: boolean): boolean {
  return next;
}

/** A thread in the sidebar: the row that opens it, and a menu, shown while the pointer or the focus is on it, to rename or delete it. */
export function ThreadListItem({ thread }: { readonly thread: Thread }) {
  const { remove } = useThreadListActions();
  // Not the whole open thread, which changes with every piece of a reply: the sidebar is in the layout, and would be drawn again for each.
  const { threadId, isConnected } = useOpenThreadSummary();
  const { open, close } = useOpenThreadActions();
  const { setOpenMobile } = useSidebar();
  const [isRenaming, setRenaming] = useReducer(isRenamingReducer, false);
  const isOpen = thread.id === threadId;
  const isUnseen = isConnected && thread.status === 'finished';
  const itemRef = useRef<HTMLLIElement>(null);
  const isRowToFocusRef = useRef(false);

  // The row is there again once the title's field is gone.
  const attachRow = useCallback((row: HTMLButtonElement | null) => {
    if (row && isRowToFocusRef.current) {
      isRowToFocusRef.current = false;
      row.focus();
    }
  }, []);

  const endRename = (): void => {
    // The focus would go with the field, and leave who uses the keyboard at the top of the page. One who left the field has it elsewhere.
    isRowToFocusRef.current = itemRef.current?.querySelector('input') === document.activeElement;
    setRenaming(false);
  };

  const handleDelete = async (): Promise<void> => {
    // Found while the row is still there.
    const neighbour = itemRef.current?.nextElementSibling ?? itemRef.current?.previousElementSibling;
    const result = await remove(thread.id);
    if (result.ok) {
      // The focus would go with the row, and leave who uses the keyboard at the top of the page.
      neighbour?.querySelector('button')?.focus();
      close(thread.id);
    }
  };

  const dot = isConnected && <ThreadStatusDot status={thread.status} />;

  return (
    <SidebarMenuItem ref={itemRef}>
      {isRenaming ? (
        <ThreadTitleInput thread={thread} onClose={endRename}>
          {dot}
        </ThreadTitleInput>
      ) : (
        <SidebarMenuButton
          ref={attachRow}
          type="button"
          isActive={isOpen}
          aria-current={isOpen ? 'true' : undefined}
          // Also what a screen reader says after the title. Out of touch with the server, the page cannot know.
          title={isConnected ? STATUS_TEXT[thread.status] : undefined}
          onClick={() => {
            open(thread.id);
            setOpenMobile(false);
          }}
        >
          {dot}
          <span className={cn(isUnseen && 'font-semibold')}>{thread.title}</span>
        </SidebarMenuButton>
      )}
      <ThreadMenu
        thread={thread}
        isHidden={isRenaming}
        onRename={() => {
          setRenaming(true);
        }}
        onDelete={() => void handleDelete()}
      />
    </SidebarMenuItem>
  );
}
