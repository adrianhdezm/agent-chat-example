import { CircleAlertIcon, FolderGit2Icon, LoaderCircleIcon, XIcon } from 'lucide-react';

import type { Repository } from '@cortex/protocol';

import { SetupCommandDialog } from '~/components/setup-command-dialog';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { t } from '~/i18n/i18n';
import { useProjectListActions } from '~/state/project-list/project-list.context';

interface RepositoryItemProps {
  readonly projectId: string;
  readonly repository: Repository;
}

/** A repository a project is connected to: where it is, how it is, and what can be done with it. */
export function RepositoryItem({ projectId, repository }: RepositoryItemProps) {
  const { retryRepository, disconnectRepository } = useProjectListActions();
  const { id, name, folder, githubName, branch, canPush, status, error } = repository;

  return (
    <li className="flex items-start gap-2 py-1.5">
      <FolderGit2Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium wrap-anywhere">{githubName ?? name}</span>
          {branch !== null && <span className="text-xs text-muted-foreground">{branch}</span>}
          {canPush === false && <Badge variant="secondary">{t('repositories.readOnly')}</Badge>}
        </p>
        <p className="text-xs wrap-anywhere text-muted-foreground">{folder}</p>
        <SetupCommandDialog projectId={projectId} repository={repository} />
        {status === 'cloning' && (
          <p role="status" className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
            <LoaderCircleIcon aria-hidden="true" className="size-3 animate-spin" />
            {t('repositories.cloning')}
          </p>
        )}
        {status === 'failed' && (
          <p className="mt-0.5 flex items-start gap-1 text-xs text-destructive">
            <CircleAlertIcon aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
            <span className="min-w-0 wrap-anywhere">{error}</span>
          </p>
        )}
      </div>
      {status === 'failed' && (
        <Button type="button" size="xs" variant="outline" onClick={() => void retryRepository(projectId, id)}>
          {t('common.retry')}
        </Button>
      )}
      <Button
        type="button"
        size="icon-xs"
        variant="ghost"
        aria-label={t('repositories.disconnect', { name })}
        onClick={() => void disconnectRepository(projectId, id)}
      >
        <XIcon />
      </Button>
    </li>
  );
}
