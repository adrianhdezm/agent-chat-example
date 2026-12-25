import { FileDiffIcon } from 'lucide-react';

import { DiffCounts } from '~/components/diff-counts';
import { Button } from '~/components/ui/button';
import { totalOf } from '~/helpers/diff.helper';
import { t } from '~/i18n/i18n';
import { cn } from '~/lib/utils';
import { useShownFiles, useShownFilesActions } from '~/state/shown-files/shown-files.context';
import { useThreadChanges, useThreadChangesActions } from '~/state/thread-changes/thread-changes.context';

/** What the open thread changed in its repositories, in short. It shows and hides all of it, and is there once there is something. */
export function ChangesButton() {
  const { status, diffs, isShown: isOpen } = useThreadChanges();
  const { show, hide } = useThreadChangesActions();
  const { files } = useShownFiles();
  const { hide: hideFiles } = useShownFilesActions();
  // Files that are looked at are in their place, until those are closed.
  const isShown = isOpen && files.length === 0;
  const { fileCount, ...lines } = totalOf(diffs);
  const isUnread = status === 'failed' || diffs.some(({ error }) => error !== null);
  // Commits can undo each other, which leaves no file changed.
  const hasCommits = diffs.some(({ commits }) => commits.length > 0);
  if (fileCount === 0 && !hasCommits && !isUnread && !isOpen) {
    return null;
  }
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      aria-expanded={isShown}
      onClick={() => {
        if (isShown) {
          hide();
        } else {
          hideFiles();
          show();
        }
      }}
    >
      <FileDiffIcon />
      {fileCount === 0 ? (
        t('changes.title')
      ) : (
        <>
          <span className={cn(lines.additions + lines.deletions > 0 && 'max-sm:sr-only')}>{t('common.files', { count: fileCount })}</span>
          <DiffCounts {...lines} />
        </>
      )}
    </Button>
  );
}
