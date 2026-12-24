import { useRef } from 'react';

import { MAX_TITLE_LENGTH, type Thread, type ThreadStatus } from '@cortex/protocol';

import { RowMenu } from '~/components/row-menu';
import { RowNameInput } from '~/components/row-name-input';
import { ThreadStatusDot } from '~/components/thread-status-dot';
import { SidebarMenuButton, SidebarMenuItem, useSidebar } from '~/components/ui/sidebar';
import { useRowRename } from '~/hooks/use-row-rename';
import { cn } from '~/lib/utils';
import { useOpenThreadActions, useOpenThreadSummary } from '~/state/open-thread/open-thread.context';
import { useThreadListActions } from '~/state/thread-list/thread-list.context';

const STATUS_TEXT: Record<ThreadStatus, string> = {
  working: 'The agent is working',
  finished: 'Finished since you last looked',
  waiting: 'Waiting for you'
};

/** A thread in the sidebar: the row that opens it, and a menu, shown while the pointer or the focus is on it, to rename or delete it. */
export function ThreadListItem({ thread }: { readonly thread: Thread }) {
  const { rename, remove } = useThreadListActions();
  // Not the whole open thread, which changes with every piece of a reply: the sidebar is in the layout, and would be drawn again for each.
  const { threadId, isConnected } = useOpenThreadSummary();
  const { open, close } = useOpenThreadActions();
  const { setOpenMobile } = useSidebar();
  const isOpen = thread.id === threadId;
  const isUnseen = isConnected && thread.status === 'finished';
  const itemRef = useRef<HTMLLIElement>(null);
  const { isRenaming, startRename, endRename, attachRow } = useRowRename(itemRef);

  const handleDelete = async (): Promise<void> => {
    // Found while the row is still there.
    const item = itemRef.current;
    // With no other thread beside it, the row of the project it is in.
    const neighbour = item?.nextElementSibling ?? item?.previousElementSibling ?? item?.parentElement?.closest('li');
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
        <RowNameInput name={thread.title} maxLength={MAX_TITLE_LENGTH} onRename={(title) => rename(thread.id, title)} onClose={endRename}>
          {dot}
        </RowNameInput>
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
      <RowMenu
        name={thread.title}
        question="Delete this thread?"
        loss={`“${thread.title}”, all that was said in it and the files its agent made will be gone for good.`}
        isHidden={isRenaming}
        onRename={startRename}
        onDelete={() => void handleDelete()}
      />
    </SidebarMenuItem>
  );
}
