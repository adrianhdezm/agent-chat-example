import type { Project } from '@cortex/protocol';

import { RepositoryItem } from '~/components/repository-item';
import { t } from '~/i18n/i18n';

/** The repositories a project is connected to. */
export function RepositoryList({ project: { id, repositories } }: { readonly project: Project }) {
  if (repositories.length === 0) {
    return <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">{t('repositories.empty')}</p>;
  }
  return (
    <ul aria-label={t('common.repositories')} className="flex min-w-0 flex-col gap-1 text-sm">
      {repositories.map((repository) => (
        <RepositoryItem key={repository.id} projectId={id} repository={repository} />
      ))}
    </ul>
  );
}
