import { HarnessList } from '~/components/harness-list';
import { LoadError } from '~/components/load-error';
import { Skeleton } from '~/components/ui/skeleton';
import { t } from '~/i18n/i18n';
import { useAgentList, useAgentListActions } from '~/state/agent-list/agent-list.context';

/** The part of the settings that says which of Claude and Codex is set up, and how to set up the other. */
export function HarnessesPage() {
  const { harnesses, error } = useAgentList();
  const { refresh } = useAgentListActions();
  return (
    <>
      <div>
        <h2 className="font-medium">{t('harness.runners')}</h2>
        <p className="text-sm text-muted-foreground">{t('harness.pageHint')}</p>
      </div>
      {error !== null && <LoadError error={error} onRetry={refresh} />}
      {harnesses === null && error === null && (
        <div role="status" className="flex flex-col gap-4">
          <span className="sr-only">{t('harness.loading')}</span>
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      )}
      {harnesses !== null && <HarnessList harnesses={harnesses} />}
    </>
  );
}
