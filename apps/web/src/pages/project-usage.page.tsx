import { useId } from 'react';
import { Link, useOutletContext } from 'react-router';

import type { Project } from '@cortex/protocol';

import { LoadError } from '~/components/load-error';
import { Skeleton } from '~/components/ui/skeleton';
import { UsageBreakdown } from '~/components/usage-breakdown';
import { type ProjectUsage, formatShare, usageOf } from '~/helpers/project-usage.helper';
import { formatTokenCount } from '~/helpers/turn.helper';
import { formatNumber } from '~/i18n/format';
import { t } from '~/i18n/i18n';
import { pathOfThread } from '~/paths';
import { useThreadList, useThreadListActions } from '~/state/thread-list/thread-list.context';
import { threadsIn } from '~/state/thread-list/thread-list.selectors';

function Summary({ usage: { threadCount, totalTokens, cacheHit } }: { readonly usage: ProjectUsage }) {
  const rows = [
    { name: t('common.threads'), value: formatNumber(threadCount) },
    { name: t('usage.totalTokens'), value: formatTokenCount(totalTokens) },
    { name: t('usage.cacheHit'), value: cacheHit === null ? '–' : formatShare(cacheHit) }
  ];
  return (
    <dl className="divide-y rounded-xl border px-4 text-sm">
      {rows.map(({ name, value }) => (
        <div key={name} className="flex items-center justify-between gap-4 py-3">
          <dt>{name}</dt>
          <dd className="text-muted-foreground tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function TopThreads({ threads }: { readonly threads: ProjectUsage['topThreads'] }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-2">
      <h2 id={titleId} className="px-4 text-sm text-muted-foreground">
        {t('usage.topThreads')}
      </h2>
      <ol className="divide-y rounded-xl border px-4 text-sm">
        {threads.map(({ id, title, tokens, share }) => (
          <li key={id} className="flex items-center gap-4 py-3">
            <Link to={pathOfThread(id)} className="min-w-0 flex-1 truncate underline-offset-4 hover:underline">
              {title}
            </Link>
            <span className="text-muted-foreground tabular-nums">{formatTokenCount(tokens)}</span>
            <span className="w-10 text-right text-muted-foreground tabular-nums">{formatShare(share)}</span>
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
  const breakdownId = useId();

  if (error !== null) {
    return <LoadError error={error} onRetry={refresh} />;
  }
  if (status === 'loading') {
    return (
      <div role="status" className="flex flex-col gap-6">
        <span className="sr-only">{t('usage.loading')}</span>
        <Skeleton className="h-32" />
        <Skeleton className="h-44" />
      </div>
    );
  }
  const usage = usageOf(threadsIn(threads, id));
  return (
    <>
      <Summary usage={usage} />
      {usage.totalTokens === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{t('usage.empty')}</p>
      ) : (
        <>
          <section aria-labelledby={breakdownId} className="flex flex-col gap-2">
            <h2 id={breakdownId} className="px-4 text-sm text-muted-foreground">
              {t('usage.breakdown')}
            </h2>
            <UsageBreakdown parts={usage.parts} />
          </section>
          <TopThreads threads={usage.topThreads} />
        </>
      )}
    </>
  );
}
