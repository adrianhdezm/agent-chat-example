import { ThreadListItem } from '~/components/thread-list-item';
import { SidebarGroup, SidebarGroupLabel, SidebarMenu, SidebarMenuSkeleton } from '~/components/ui/sidebar';
import { useProjectList } from '~/state/project-list/project-list.context';
import { useThreadList } from '~/state/thread-list/thread-list.context';
import { threadsIn } from '~/state/thread-list/thread-list.selectors';

/** What stands in for the threads outside any project when there are none to show. An error has its own place, above. */
function NoThreads() {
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
  return (
    <p className="px-2 py-1 text-sm text-muted-foreground">{threads.length === 0 ? 'No threads yet' : 'No threads outside a project'}</p>
  );
}

/** The threads in the sidebar that are outside any project. */
export function ThreadList() {
  const { threads } = useThreadList();
  const { status } = useProjectList();
  // Without the projects, the threads in one would be nowhere if they were not here.
  const outside = status === 'failed' ? threads : threadsIn(threads, null);
  return (
    <nav aria-label="Threads">
      <SidebarGroup>
        <SidebarGroupLabel>Threads</SidebarGroupLabel>
        {outside.length === 0 ? (
          <NoThreads />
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
