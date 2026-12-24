import { ChangesButton } from '~/components/changes-button';
import { PageHeader } from '~/components/page-header';
import { formatTokens } from '~/helpers/turn.helper';
import { cn } from '~/lib/utils';
import { useOpenThreadSummary } from '~/state/open-thread/open-thread.context';
import { useThreadList } from '~/state/thread-list/thread-list.context';

/** The bar over the messages: the sidebar's toggle and, with a thread open, its title, its tokens, what it changed and whether the server is reachable. */
export function ThreadHeader() {
  const { threads } = useThreadList();
  const { threadId, isConnected } = useOpenThreadSummary();
  const thread = threads.find(({ id }) => id === threadId);
  const tokens = thread && formatTokens(thread.usage);

  return (
    <PageHeader>
      {threadId !== null && (
        <>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-medium">{thread?.title ?? 'Thread'}</h1>
            {tokens != null && <p className="truncate text-xs text-muted-foreground tabular-nums">Total: {tokens}</p>}
          </div>
          <ChangesButton />
          <p role="status" className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
            <span aria-hidden="true" className={cn('size-2 rounded-full', isConnected ? 'bg-success' : 'bg-destructive')} />
            <span className={cn(isConnected && 'max-sm:sr-only')}>{isConnected ? 'Connected' : 'Disconnected'}</span>
          </p>
        </>
      )}
    </PageHeader>
  );
}
