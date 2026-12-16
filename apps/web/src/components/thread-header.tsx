import { SidebarTrigger } from '~/components/ui/sidebar';
import { useOpenThread } from '~/contexts/open-thread-context';
import { useThreadList } from '~/contexts/thread-list-context';
import { formatTokens } from '~/lib/turn-stats';
import { cn } from '~/lib/utils';

/** The bar over the messages: the sidebar's toggle and, with a thread open, its title, its tokens and whether the server is reachable. */
export function ThreadHeader() {
  const { threads } = useThreadList();
  const { threadId, isConnected } = useOpenThread();
  const thread = threads.find(({ id }) => id === threadId);
  const tokens = thread && formatTokens(thread.usage);

  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
      <SidebarTrigger />
      {threadId !== null && (
        <>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-medium">{thread?.title ?? 'Thread'}</h1>
            {tokens != null && <p className="truncate text-xs text-muted-foreground tabular-nums">Total: {tokens}</p>}
          </div>
          <p role="status" className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
            <span aria-hidden="true" className={cn('size-2 rounded-full', isConnected ? 'bg-success' : 'bg-destructive')} />
            {isConnected ? 'Connected' : 'Disconnected'}
          </p>
        </>
      )}
    </header>
  );
}
