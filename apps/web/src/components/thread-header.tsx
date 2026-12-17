import { PlusIcon } from 'lucide-react';

import type { Thread } from '@cortex/protocol';

import { HarnessIcon } from '~/components/harness-icon';
import { PageHeader } from '~/components/page-header';
import { Button } from '~/components/ui/button';
import { useOpenThread } from '~/contexts/open-thread-context';
import { useThreadList } from '~/contexts/thread-list-context';
import { sharersOf } from '~/lib/shared-files';
import { formatTokens } from '~/lib/turn-stats';
import { cn } from '~/lib/utils';

/** Who else works in the files of the open thread, and the button that puts another agent there. */
function Sharers({ thread }: { readonly thread: Thread }) {
  const { threads, create } = useThreadList();
  const { open } = useOpenThread();

  const handleAdd = async (): Promise<void> => {
    const added = await create(thread.id);
    if (added) {
      open(added.id);
    }
  };

  return (
    <div className="flex min-w-0 shrink-0 items-center gap-1">
      {sharersOf(thread, threads).map((sharer) => (
        <Button
          key={sharer.id}
          variant="ghost"
          size="sm"
          className="max-w-32 px-2"
          aria-label={`${sharer.agent.name} works in the same files: open “${sharer.title}”`}
          title={sharer.title}
          onClick={() => {
            open(sharer.id);
          }}
        >
          <HarnessIcon harness={sharer.agent.harness} />
          <span className="truncate max-sm:sr-only">{sharer.agent.name}</span>
        </Button>
      ))}
      <Button variant="ghost" size="sm" aria-label="Add another agent" title="Add another agent" onClick={() => void handleAdd()}>
        <PlusIcon />
        <span className="max-md:sr-only">Add agent</span>
      </Button>
    </div>
  );
}

/** The bar over the messages: the sidebar's toggle and, with a thread open, its title, its tokens and whether the server is reachable. */
export function ThreadHeader() {
  const { threads } = useThreadList();
  const { threadId, isConnected } = useOpenThread();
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
          {thread?.workingCopyId != null && <Sharers thread={thread} />}
          <p role="status" className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
            <span aria-hidden="true" className={cn('size-2 rounded-full', isConnected ? 'bg-success' : 'bg-destructive')} />
            {isConnected ? 'Connected' : 'Disconnected'}
          </p>
        </>
      )}
    </PageHeader>
  );
}
