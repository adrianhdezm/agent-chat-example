import { ChevronRightIcon } from 'lucide-react';
import { Suspense, lazy } from 'react';

import type { ChangedFile as ChangedFileModel } from '@cortex/protocol';

import { DiffCounts } from '~/components/diff-counts';
import { Badge } from '~/components/ui/badge';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '~/components/ui/collapsible';
import { Skeleton } from '~/components/ui/skeleton';
import { withoutLines } from '~/helpers/diff.helper';

const FileDiff = lazy(() => import('~/components/file-diff'));

const CHANGES = { added: 'New', modified: null, renamed: 'Renamed', deleted: 'Deleted' } as const;

interface ChangedFileProps {
  /** The name of the repository it is in. */
  readonly repository: string;
  readonly file: ChangedFileModel;
  readonly isOpenAtFirst: boolean;
}

/** A file that a thread changed: where it is and how much changed, and under it the lines, which can be folded away. */
export function ChangedFile({ repository, file, isOpenAtFirst }: ChangedFileProps) {
  const { path, previousPath, change, additions, deletions, hunks } = file;
  const label = CHANGES[change];

  return (
    <Collapsible defaultOpen={isOpenAtFirst} render={<li />} className="overflow-hidden rounded-lg border">
      <CollapsibleTrigger className="group flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted focus-visible:-outline-offset-2">
        <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground group-data-panel-open:rotate-90" />
        <span className="min-w-0 flex-1 wrap-anywhere">
          {previousPath !== null && <span className="text-muted-foreground">{previousPath} → </span>}
          {path}
        </span>
        {label !== null && <Badge variant="secondary">{label}</Badge>}
        {additions + deletions > 0 && <DiffCounts additions={additions} deletions={deletions} />}
      </CollapsibleTrigger>
      <CollapsibleContent className="border-t">
        {hunks === null ? (
          <p className="px-3 py-2 text-sm text-muted-foreground">{withoutLines(file)}</p>
        ) : (
          <Suspense fallback={<Skeleton className="m-3 h-16" />}>
            <FileDiff repository={repository} file={file} hunks={hunks} />
          </Suspense>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}
