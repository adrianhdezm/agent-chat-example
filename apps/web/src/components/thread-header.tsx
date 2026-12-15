import { SidebarTrigger } from '~/components/ui/sidebar';
import { useOpenThread } from '~/contexts/open-thread-context';
import { useThreadList } from '~/contexts/thread-list-context';
import { cn } from '~/lib/utils';

/** The bar over the conversation: the sidebar's toggle and, with a thread open, its title and whether the server is reachable. */
export function ThreadHeader() {
  const { threads } = useThreadList();
  const { conversation, isConnected } = useOpenThread();
  const { threadId } = conversation;

  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
      <SidebarTrigger />
      {threadId !== null && (
        <>
          <h1 className="min-w-0 flex-1 truncate text-sm font-medium">{threads.find(({ id }) => id === threadId)?.title ?? 'Thread'}</h1>
          <p role="status" className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
            <span aria-hidden="true" className={cn('size-2 rounded-full', isConnected ? 'bg-success' : 'bg-destructive')} />
            {isConnected ? 'Connected' : 'Disconnected'}
          </p>
        </>
      )}
    </header>
  );
}
