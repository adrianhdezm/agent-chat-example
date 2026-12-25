import { CircleAlertIcon } from 'lucide-react';

import type { RepositoryDiff } from '@cortex/protocol';

import { ChangedFile } from '~/components/changed-file';
import { DiffCounts } from '~/components/diff-counts';
import { Alert, AlertDescription } from '~/components/ui/alert';
import { openAtFirst } from '~/helpers/diff.helper';
import { t } from '~/i18n/i18n';

/** What a thread changed in one of its repositories: the commits it has made, and all that is changed, file by file. */
export function RepositoryChanges({ diff }: { readonly diff: RepositoryDiff }) {
  const { name, files, fileCount, additions, deletions, commits, uncommittedCount, error } = diff;
  const open = openAtFirst(files);
  const missing = fileCount - files.length;

  return (
    <section aria-label={name} className="flex flex-col gap-2">
      <div className="flex items-baseline gap-2">
        <h3 className="min-w-0 truncate text-sm font-medium">{name}</h3>
        {fileCount > 0 && (
          <>
            <span className="shrink-0 text-xs text-muted-foreground">{t('common.files', { count: fileCount })}</span>
            <DiffCounts additions={additions} deletions={deletions} />
          </>
        )}
      </div>
      {error !== null && (
        <Alert variant="destructive">
          <CircleAlertIcon />
          <AlertDescription className="wrap-anywhere">{t('changes.loadErrorWhy', { error })}</AlertDescription>
        </Alert>
      )}
      {commits.length > 0 && (
        <div className="flex flex-col gap-1 rounded-md border px-3 py-2 text-sm">
          <ul aria-label={t('changes.commits')} className="flex flex-col gap-1">
            {commits.map(({ id, subject }) => (
              <li key={id} className="flex min-w-0 items-baseline gap-2">
                <code className="shrink-0 text-xs text-muted-foreground">{id.slice(0, 7)}</code>
                <span className="min-w-0 wrap-anywhere">{subject}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            {uncommittedCount === 0 ? t('changes.allCommitted') : t('changes.uncommitted', { count: uncommittedCount })}
          </p>
        </div>
      )}
      {files.length > 0 && (
        <ul className="flex flex-col gap-2">
          {files.map((file) => (
            <ChangedFile key={file.path} repository={name} file={file} isOpenAtFirst={open.has(file.path)} />
          ))}
        </ul>
      )}
      {missing > 0 && <p className="text-sm text-muted-foreground">{t('changes.unlisted', { count: missing })}</p>}
    </section>
  );
}
