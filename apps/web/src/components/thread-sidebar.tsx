import { useReducer } from 'react';

import { LoadError } from '~/components/load-error';
import { NEW_THREAD, SEARCH_THREADS, ThreadActions } from '~/components/thread-actions';
import { ThreadListItem } from '~/components/thread-list-item';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuSkeleton,
  SidebarRail,
  useSidebar
} from '~/components/ui/sidebar';
import { useShortcut } from '~/hooks/use-shortcut';
import { useSidebarSearch } from '~/hooks/use-sidebar-search';
import { useOpenThreadActions } from '~/state/open-thread/open-thread.context';
import { useThreadList, useThreadListActions } from '~/state/thread-list/thread-list.context';
import { searchThreads } from '~/state/thread-list/thread-list.selectors';

type QueryAction = { readonly type: 'edited'; readonly query: string } | { readonly type: 'cleared' };

function queryReducer(_query: string, action: QueryAction): string {
  return action.type === 'edited' ? action.query : '';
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
    const result = await create();
    if (result.ok) {
      open(result.value.id);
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
