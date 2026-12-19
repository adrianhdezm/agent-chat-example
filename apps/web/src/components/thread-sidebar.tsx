import { Trash2Icon } from 'lucide-react';
import { useReducer, useRef } from 'react';

import type { Thread, ThreadStatus } from '@cortex/protocol';

import { ConfirmDestructive } from '~/components/confirm-destructive';
import { LoadError } from '~/components/load-error';
import { NEW_THREAD, SEARCH_THREADS, ThreadActions } from '~/components/thread-actions';
import { ThreadStatusDot } from '~/components/thread-status-dot';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarRail,
  useSidebar
} from '~/components/ui/sidebar';
import { warningOf } from '~/helpers/unsaved-work.helper';
import { useShortcut } from '~/hooks/use-shortcut';
import { useSidebarSearch } from '~/hooks/use-sidebar-search';
import { cn } from '~/lib/utils';
import { fetchUnsavedWork } from '~/services/thread.service';
import { useOpenThreadActions, useOpenThreadSummary } from '~/state/open-thread/open-thread.context';
import { useThreadList, useThreadListActions } from '~/state/thread-list/thread-list.context';
import { searchThreads } from '~/state/thread-list/thread-list.selectors';

type QueryAction = { readonly type: 'edited'; readonly query: string } | { readonly type: 'cleared' };

function queryReducer(_query: string, action: QueryAction): string {
  return action.type === 'edited' ? action.query : '';
}

const STATUS_TEXT: Record<ThreadStatus, string> = {
  working: 'The agent is working',
  finished: 'Finished since you last looked',
  waiting: 'Waiting for you'
};

function ThreadListItem({ thread }: { readonly thread: Thread }) {
  const { remove } = useThreadListActions();
  // Not the whole open thread, which changes with every piece of a reply: the sidebar is in the layout, and would be drawn again for each.
  const { threadId, isConnected } = useOpenThreadSummary();
  const { open, close } = useOpenThreadActions();
  const { setOpenMobile } = useSidebar();
  const isOpen = thread.id === threadId;
  const isUnseen = isConnected && thread.status === 'finished';
  const itemRef = useRef<HTMLLIElement>(null);
  const [warning, setWarning] = useReducer((_warning: string | undefined, next: string | undefined) => next, undefined);

  const findUnsavedWork = async (): Promise<void> => {
    try {
      const work = await fetchUnsavedWork(thread.id);
      setWarning(warningOf(work));
    } catch (err) {
      console.error('Could not look for unsaved work', err);
      setWarning('It could not be checked whether its files have work that is nowhere else.');
    }
  };

  const handleDelete = async (): Promise<void> => {
    // Found while the row is still there.
    const neighbour = itemRef.current?.nextElementSibling ?? itemRef.current?.previousElementSibling;
    const isDeleted = await remove(thread.id);
    if (isDeleted) {
      // The focus would go with the row, and leave who uses the keyboard at the top of the page.
      neighbour?.querySelector('button')?.focus();
      close(thread.id);
    }
  };

  return (
    <SidebarMenuItem ref={itemRef}>
      <SidebarMenuButton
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
        {isConnected && <ThreadStatusDot status={thread.status} />}
        <span className={cn(isUnseen && 'font-semibold')}>{thread.title}</span>
      </SidebarMenuButton>
      <ConfirmDestructive
        trigger={<SidebarMenuAction type="button" showOnHover aria-label={`Delete ${thread.title}`} />}
        title="Delete this thread?"
        description={
          <>
            “{thread.title}” and all that was said in it will be gone for good.
            {warning !== undefined && <strong className="mt-2 block font-medium text-destructive">{warning}</strong>}
          </>
        }
        onAsk={() => void findUnsavedWork()}
        onConfirm={() => void handleDelete()}
      >
        <Trash2Icon />
      </ConfirmDestructive>
    </SidebarMenuItem>
  );
}

/** What stands in for the threads when there are none to show. An error has its own place, above. */
function NoThreads({ isSearching }: { readonly isSearching: boolean }) {
  const { status } = useThreadList();
  if (status === 'loading') {
    return (
      <div role="status">
        <span className="sr-only">Loading threads</span>
        <SidebarMenuSkeleton />
        <SidebarMenuSkeleton />
        <SidebarMenuSkeleton />
      </div>
    );
  }
  if (status === 'failed') {
    return null;
  }
  return <p className="px-2 py-1 text-sm text-muted-foreground">{isSearching ? 'No threads found' : 'No threads yet'}</p>;
}

/** The sidebar: the threads, with a search, and the button that starts one. On a phone it lies over the open thread until one is opened. */
export function ThreadSidebar() {
  const { threads, error } = useThreadList();
  const { refresh, create } = useThreadListActions();
  const { open } = useOpenThreadActions();
  const { setOpenMobile } = useSidebar();
  const [query, dispatch] = useReducer(queryReducer, '');
  const found = searchThreads(threads, query);

  const handleCreate = async (): Promise<void> => {
    const thread = await create();
    if (thread) {
      open(thread.id);
      setOpenMobile(false);
      // The new thread would not match it, and be missing from the list.
      dispatch({ type: 'cleared' });
    }
  };

  const { attach, focus } = useSidebarSearch();

  // Here and not in the actions, which are not there while the sidebar is closed on a phone.
  useShortcut(NEW_THREAD, () => void handleCreate());
  useShortcut(SEARCH_THREADS, focus);

  return (
    <Sidebar>
      <SidebarHeader>
        <p className="flex h-8 items-center gap-2 px-2 text-sm font-semibold">
          <img src="/icon.svg" alt="" className="size-5" />
          Cortex
        </p>
        <ThreadActions
          query={query}
          searchRef={attach}
          onSearch={(text) => {
            dispatch({ type: 'edited', query: text });
          }}
          onCreate={() => void handleCreate()}
          onLeave={() => {
            setOpenMobile(false);
          }}
        />
        {error !== null && <LoadError error={error} onRetry={refresh} />}
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label="Threads">
          <SidebarGroup>
            <SidebarGroupLabel>Threads</SidebarGroupLabel>
            {found.length === 0 ? (
              <NoThreads isSearching={threads.length > 0} />
            ) : (
              <SidebarMenu className="gap-0.5">
                {found.map((thread) => (
                  <ThreadListItem key={thread.id} thread={thread} />
                ))}
              </SidebarMenu>
            )}
          </SidebarGroup>
        </nav>
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
}
