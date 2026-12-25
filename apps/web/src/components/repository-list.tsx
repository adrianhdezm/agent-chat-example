import type { Project } from '@cortex/protocol';

import { RepositoryItem } from '~/components/repository-item';

/** The repositories a project is connected to. */
export function RepositoryList({ project: { id, repositories } }: { readonly project: Project }) {
  if (repositories.length === 0) {
    return <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">No repositories yet</p>;
  }
  return (
    <ul aria-label="Repositories" className="flex min-w-0 flex-col gap-1 text-sm">
      {repositories.map((repository) => (
        <RepositoryItem key={repository.id} projectId={id} repository={repository} />
      ))}
    </ul>
  );
}
