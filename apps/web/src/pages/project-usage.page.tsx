import { ChevronRightIcon } from 'lucide-react';
import { useId } from 'react';
import { Link, useOutletContext } from 'react-router';

import type { Project } from '@cortex/protocol';

import { LoadError } from '~/components/load-error';
import { Skeleton } from '~/components/ui/skeleton';
import { UsageBreakdown } from '~/components/usage-breakdown';
import { type ProjectUsage, formatShare, usageOf } from '~/helpers/project-usage.helper';
import { formatTokenCount } from '~/helpers/turn.helper';
import { pathOfThread } from '~/paths';
import { useThreadList, useThreadListActions } from '~/state/thread-list/thread-list.context';
import { threadsIn } from '~/state/thread-list/thread-list.selectors';

function Total({ usage: { totalTokens, cacheHit } }: { readonly usage: ProjectUsage }) {
  return (
    <div>
      <p className="text-3xl font-medium tabular-nums">{formatTokenCount(totalTokens)} tokens</p>
      {cacheHit !== null && cacheHit > 0 && (
        <p className="text-sm text-muted-foreground">{formatShare(cacheHit)} of the input came from the cache</p>
      )}
    </div>
  );
}

function TopThreads({ threads }: { readonly threads: ProjectUsage['topThreads'] }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-2">
      <h2 id={titleId} className="text-sm font-medium">
        Top threads
      </h2>
      <ol className="-mx-3 text-sm">
        {threads.map(({ id, title, tokens, share }) => (
          <li key={id}>
            <Link
              to={pathOfThread(id)}
              className="flex items-center gap-4 rounded-md px-3 py-2 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span className="min-w-0 flex-1 truncate">{title}</span>
              <span className="text-muted-foreground tabular-nums">{formatTokenCount(tokens)}</span>
              <span className="w-10 text-right text-muted-foreground tabular-nums">{formatShare(share)}</span>
              <ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The part of a project with the tokens its threads used. It follows them as they work, as the list of threads does. */
export function ProjectUsagePage() {
  const { id } = useOutletContext<Project>();
  const { status, threads, error } = useThreadList();
  const { refresh } = useThreadListActions();

  if (error !== null) {
    return <LoadError error={error} onRetry={refresh} />;
  }
  if (status === 'loading') {
    return (
      <div role="status" className="flex flex-col gap-6">
        <span className="sr-only">Loading the usage</span>
        <Skeleton className="h-32" />
        <Skeleton className="h-44" />
      </div>
    );
  }
  const usage = usageOf(threadsIn(threads, id));
  return (
    <>
      {usage.totalTokens === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          No tokens used yet. They are counted as each turn of an agent ends.
        </p>
      ) : (
        <>
          <Total usage={usage} />
          <UsageBreakdown parts={usage.parts} />
          <TopThreads threads={usage.topThreads} />
        </>
      )}
    </>
  );
}
