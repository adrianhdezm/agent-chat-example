import { ChangesButton } from '~/components/changes-button';
import { PageHeader } from '~/components/page-header';
import { PullRequestButton } from '~/components/pull-request-button';
import { pullRequestsOf } from '~/helpers/diff.helper';
import { formatTokens } from '~/helpers/turn.helper';
import { cn } from '~/lib/utils';
import { useOpenThreadSummary } from '~/state/open-thread/open-thread.context';
import { useThreadChanges } from '~/state/thread-changes/thread-changes.context';
import { useThreadList } from '~/state/thread-list/thread-list.context';

/** The bar over the messages: the sidebar's toggle and, with a thread open, its title, its tokens, what it changed, its pull requests and whether the server is reachable. */
export function ThreadHeader() {
  const { threads } = useThreadList();
  const { threadId, isConnected } = useOpenThreadSummary();
  const { diffs } = useThreadChanges();
  const pullRequests = pullRequestsOf(diffs);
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
          {pullRequests.map((pullRequest) => (
            <PullRequestButton key={pullRequest.repository} pullRequest={pullRequest} isNamed={pullRequests.length > 1} />
          ))}
          <p role="status" className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
            <span aria-hidden="true" className={cn('size-2 rounded-full', isConnected ? 'bg-success' : 'bg-destructive')} />
            <span className={cn(isConnected && 'max-sm:sr-only')}>{isConnected ? 'Connected' : 'Disconnected'}</span>
          </p>
        </>
      )}
    </PageHeader>
  );
}
