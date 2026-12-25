import { LineCommentsBar } from '~/components/line-comments-bar';
import { LoadError } from '~/components/load-error';
import { RepositoryChanges } from '~/components/repository-changes';
import { SidePanel } from '~/components/side-panel';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '~/components/ui/empty';
import { Skeleton } from '~/components/ui/skeleton';
import { t } from '~/i18n/i18n';
import { useThreadChanges, useThreadChangesActions } from '~/state/thread-changes/thread-changes.context';

/** The changes, over the comments on them. */
function Changes({ onSent }: { readonly onSent: () => void }) {
  const { status, diffs } = useThreadChanges();
  const { refresh } = useThreadChangesActions();
  const changed = diffs.filter(({ fileCount, commits, error }) => fileCount > 0 || commits.length > 0 || error !== null);

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-3">
        {status === 'failed' && <LoadError error={t('changes.loadError')} onRetry={refresh} />}
        {status === 'loading' && <Skeleton aria-label={t('changes.loading')} className="h-24 shrink-0" />}
        {status === 'ready' && changed.length === 0 && (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{t('changes.empty')}</EmptyTitle>
              <EmptyDescription>{t('changes.emptyHint')}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
        {changed.map((diff) => (
          <RepositoryChanges key={diff.name} diff={diff} />
        ))}
      </div>
      <LineCommentsBar onSent={onSent} />
    </>
  );
}

/** What the open thread changed in its repositories. */
export function ChangesPanel() {
  const { isShown } = useThreadChanges();
  const { hide } = useThreadChangesActions();

  return (
    <SidePanel title={t('changes.title')} closeLabel={t('changes.close')} isShown={isShown} onClose={hide}>
      {/* Where the reply is under it, it makes way for that. */}
      {(isBeside) => <Changes onSent={isBeside ? () => undefined : hide} />}
    </SidePanel>
  );
}
