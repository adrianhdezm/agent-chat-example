import { XIcon } from 'lucide-react';
import { useEffect } from 'react';

import { LineCommentsBar } from '~/components/line-comments-bar';
import { LoadError } from '~/components/load-error';
import { RepositoryChanges } from '~/components/repository-changes';
import { Button } from '~/components/ui/button';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '~/components/ui/empty';
import { Sheet, SheetContent, SheetTitle } from '~/components/ui/sheet';
import { Skeleton } from '~/components/ui/skeleton';
import { useMediaQuery } from '~/hooks/use-media-query';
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

function SidePanel({ onClose }: { readonly onClose: () => void }) {
  // Closed with the keyboard, it gives the focus back to what opened it, as a sheet does.
  useEffect(() => {
    const opener = document.activeElement;
    return () => {
      if (opener instanceof HTMLElement && document.activeElement === document.body) {
        opener.focus();
      }
    };
  }, []);

  return (
    <aside aria-label={t('changes.title')} className="flex w-1/2 max-w-3xl shrink-0 flex-col border-l">
      <div className="flex h-12 shrink-0 items-center justify-between border-b px-3">
        <h2 className="text-sm font-medium">{t('changes.title')}</h2>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={t('changes.close')} onClick={onClose}>
          <XIcon />
        </Button>
      </div>
      {/* The thread is beside it. */}
      <Changes onSent={() => undefined} />
    </aside>
  );
}

/** What the open thread changed in its repositories: beside the messages, or over all of the screen where there is no room for both. */
export function ChangesPanel() {
  const { isShown } = useThreadChanges();
  const { hide } = useThreadChangesActions();
  const isWide = useMediaQuery('(min-width: 64rem)');

  if (!isWide) {
    return (
      <Sheet
        open={isShown}
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            hide();
          }
        }}
      >
        <SheetContent className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-none">
          <SheetTitle className="flex h-12 shrink-0 items-center border-b px-3 text-sm">{t('changes.title')}</SheetTitle>
          {/* The reply is under it. */}
          <Changes onSent={hide} />
        </SheetContent>
      </Sheet>
    );
  }
  return isShown && <SidePanel onClose={hide} />;
}
