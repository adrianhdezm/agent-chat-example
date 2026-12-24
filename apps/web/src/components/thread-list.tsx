import type { Thread } from '@cortex/protocol';

import { ThreadListItem } from '~/components/thread-list-item';
import { SidebarGroup, SidebarGroupLabel, SidebarMenu, SidebarMenuSkeleton } from '~/components/ui/sidebar';
import { useProjectList } from '~/state/project-list/project-list.context';
import { useThreadList } from '~/state/thread-list/thread-list.context';
import { threadsIn } from '~/state/thread-list/thread-list.selectors';

/** What stands in for the threads outside any project when there are none to show. An error has its own place, above. */
function NoThreads({ isSearching }: { readonly isSearching: boolean }) {
  const { status, threads } = useThreadList();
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
  const others = threads.length === 0 ? 'No threads yet' : 'No threads outside a project';
  return <p className="px-2 py-1 text-sm text-muted-foreground">{isSearching ? 'No threads found' : others}</p>;
}

interface ThreadListProps {
  /** The threads to show, also those in a project: what the search found, while there is one. */
  readonly found: readonly Thread[];
  readonly isSearching: boolean;
}

/** The threads in the sidebar that are outside any project. */
export function ThreadList({ found, isSearching }: ThreadListProps) {
  const { status } = useProjectList();
  // Without the projects, the threads in one would be nowhere if they were not here.
  const outside = status === 'failed' ? found : threadsIn(found, null);

  // What the search found is all in the projects, above.
  if (isSearching && outside.length === 0 && found.length > 0) {
    return null;
  }
  return (
    <nav aria-label="Threads">
      <SidebarGroup>
        <SidebarGroupLabel>Threads</SidebarGroupLabel>
        {outside.length === 0 ? (
          <NoThreads isSearching={isSearching} />
        ) : (
          <SidebarMenu className="gap-0.5">
            {outside.map((thread) => (
              <ThreadListItem key={thread.id} thread={thread} />
            ))}
          </SidebarMenu>
        )}
      </SidebarGroup>
    </nav>
  );
}
