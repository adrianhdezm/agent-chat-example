import { MessagesSquareIcon, Trash2Icon } from 'lucide-react';
import { useReducer } from 'react';

import type { Thread } from '@agent-chat/protocol';

import { NEW_THREAD, SEARCH_THREADS, ThreadActions } from '~/components/thread-actions';
import { ThreadStatusDot } from '~/components/thread-status-dot';
import { Alert, AlertDescription } from '~/components/ui/alert';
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
import { useOpenThread } from '~/contexts/open-thread-context';
import { useThreadList } from '~/contexts/thread-list-context';
import { useShortcut } from '~/hooks/use-shortcut';
import { useSidebarSearch } from '~/hooks/use-sidebar-search';
import { searchThreads } from '~/lib/thread-list';

type QueryAction = { readonly type: 'edited'; readonly query: string } | { readonly type: 'cleared' };

function queryReducer(_query: string, action: QueryAction): string {
  return action.type === 'edited' ? action.query : '';
}

function ThreadListItem({ thread }: { readonly thread: Thread }) {
  const { remove } = useThreadList();
  const { threadId, isConnected, open, close } = useOpenThread();
  const { setOpenMobile } = useSidebar();
  const isOpen = thread.id === threadId;
  const threadStatus = thread.isWorking ? 'The agent is working' : 'Waiting for you';

  const handleDelete = async (): Promise<void> => {
    const isDeleted = await remove(thread.id);
    if (isDeleted) {
      close(thread.id);
    }
  };

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        type="button"
        isActive={isOpen}
        aria-current={isOpen ? 'true' : undefined}
        // Also what a screen reader says after the title. Out of touch with the server, the page cannot know.
        title={isConnected ? threadStatus : undefined}
        onClick={() => {
          open(thread.id);
          setOpenMobile(false);
        }}
      >
        {isConnected && <ThreadStatusDot isWorking={thread.isWorking} />}
        <span>{thread.title}</span>
      </SidebarMenuButton>
      <SidebarMenuAction type="button" showOnHover aria-label={`Delete ${thread.title}`} onClick={() => void handleDelete()}>
        <Trash2Icon />
      </SidebarMenuAction>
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
  const { threads, error, create } = useThreadList();
  const { open } = useOpenThread();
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
          <MessagesSquareIcon aria-hidden="true" className="size-4" />
          Simple Threads
        </p>
        <ThreadActions
          query={query}
          searchRef={attach}
          onSearch={(text) => {
            dispatch({ type: 'edited', query: text });
          }}
          onCreate={() => void handleCreate()}
        />
        {error !== null && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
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
