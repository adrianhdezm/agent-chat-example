import type { Project } from '@cortex/protocol';

import { ConnectRepositoryDialog } from '~/components/connect-repository-dialog';
import { RepositoryItem } from '~/components/repository-item';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '~/components/ui/dialog';

interface RepositoriesDialogProps {
  readonly project: Project;
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  /** What has the focus once it closes: what opened it is gone by then. */
  readonly focusAfter: () => HTMLElement | null;
}

/** The repositories a project is connected to, and a button that connects another. */
export function RepositoriesDialog({ project, isOpen, onOpenChange, focusAfter }: RepositoriesDialogProps) {
  const { id, name, repositories } = project;
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent
        finalFocus={focusAfter}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto data-nested-dialog-open:opacity-0 sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle className="pr-8 leading-tight wrap-anywhere">Repositories of {name}</DialogTitle>
          <DialogDescription>
            Each new thread gets a worktree of all of them, at the latest of the branch shown. Disconnecting one leaves its folder as it is.
          </DialogDescription>
        </DialogHeader>
        {repositories.length === 0 ? (
          <p className="rounded-lg border border-dashed p-4 text-center text-muted-foreground">No repositories yet</p>
        ) : (
          <ul aria-label="Repositories" className="flex min-w-0 flex-col gap-1">
            {repositories.map((repository) => (
              <RepositoryItem key={repository.id} projectId={id} repository={repository} />
            ))}
          </ul>
        )}
        <ConnectRepositoryDialog projectId={id} />
      </DialogContent>
    </Dialog>
  );
}
