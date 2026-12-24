import { FileDiffIcon } from 'lucide-react';

import { DiffCounts } from '~/components/diff-counts';
import { Button } from '~/components/ui/button';
import { formatFileCount, totalOf } from '~/helpers/diff.helper';
import { cn } from '~/lib/utils';
import { useThreadChanges, useThreadChangesActions } from '~/state/thread-changes/thread-changes.context';

/** What the open thread changed in its repositories, in short. It shows and hides all of it, and is there once there is something. */
export function ChangesButton() {
  const { status, diffs, isShown } = useThreadChanges();
  const { show, hide } = useThreadChangesActions();
  const { fileCount, ...lines } = totalOf(diffs);
  const isUnread = status === 'failed' || diffs.some(({ error }) => error !== null);
  if (fileCount === 0 && !isUnread && !isShown) {
    return null;
  }
  return (
    <Button type="button" variant="outline" size="sm" aria-expanded={isShown} onClick={isShown ? hide : show}>
      <FileDiffIcon />
      {fileCount === 0 ? (
        'Changes'
      ) : (
        <>
          <span className={cn(lines.additions + lines.deletions > 0 && 'max-sm:sr-only')}>{formatFileCount(fileCount)}</span>
          <DiffCounts {...lines} />
        </>
      )}
    </Button>
  );
}
