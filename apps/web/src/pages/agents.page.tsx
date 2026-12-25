import { Link } from 'react-router';

import { HARNESS_NAME, needsSetup } from '@cortex/protocol';

import { AgentCard } from '~/components/agent-card';
import { LoadError } from '~/components/load-error';
import { NewAgentDialog } from '~/components/new-agent-dialog';
import { PageHeader } from '~/components/page-header';
import { Skeleton } from '~/components/ui/skeleton';
import { formatNames } from '~/i18n/format';
import { t } from '~/i18n/i18n';
import { HARNESSES_PATH } from '~/paths';
import { useAgentList, useAgentListActions } from '~/state/agent-list/agent-list.context';
import { shownAgents } from '~/state/agent-list/agent-list.selectors';

/** The agents a thread can be with, as cards, and where a new one is made. */
export function AgentsPage() {
  const { status, agents, harnesses, error } = useAgentList();
  const { refresh } = useAgentListActions();
  const missing = (harnesses?.harnesses ?? []).filter(({ status: login }) => needsSetup(login)).map(({ id }) => HARNESS_NAME[id]);
  return (
    <>
      <PageHeader>
        <h1 className="flex-1 truncate text-sm font-medium">{t('common.agents')}</h1>
        <NewAgentDialog />
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 sm:p-6">
          <p className="text-sm text-muted-foreground">
            {t('agents.pageHint')}
            {missing.length > 0 && (
              <>
                {' '}
                {t('agents.missing', { count: missing.length, names: formatNames(missing) })}{' '}
                <Link to={HARNESSES_PATH} className="underline underline-offset-4 hover:text-foreground">
                  {t('harness.setUp', { names: formatNames(missing, 'disjunction') })}
                </Link>
              </>
            )}
          </p>
          {error !== null && <LoadError error={error} onRetry={refresh} />}
          {status === 'loading' && (
            <div role="status" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <span className="sr-only">{t('agents.loading')}</span>
              <Skeleton className="h-32" />
              <Skeleton className="h-32" />
            </div>
          )}
          <ul aria-label={t('common.agents')} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {shownAgents(agents, harnesses).map((agent) => (
              <li key={agent.id} className="min-w-0">
                <AgentCard agent={agent} />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
}
