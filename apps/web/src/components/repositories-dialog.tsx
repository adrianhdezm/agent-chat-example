import type { Project } from '@cortex/protocol';

import { ConnectRepositoryDialog } from '~/components/connect-repository-dialog';
import { RepositoryList } from '~/components/repository-list';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import { ABOUT_REPOSITORIES } from '~/helpers/repository.helper';

interface RepositoriesDialogProps {
  readonly project: Project;
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  /** What has the focus once it closes: what opened it is gone by then. */
  readonly focusAfter: () => HTMLElement | null;
}

/** The repositories a project is connected to, and a button that connects another. */
export function RepositoriesDialog({ project, isOpen, onOpenChange, focusAfter }: RepositoriesDialogProps) {
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent
        finalFocus={focusAfter}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto data-nested-dialog-open:opacity-0 sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle className="pr-8 leading-tight wrap-anywhere">Repositories of {project.name}</DialogTitle>
          <DialogDescription>{ABOUT_REPOSITORIES}</DialogDescription>
        </DialogHeader>
        <RepositoryList project={project} />
        <ConnectRepositoryDialog projectId={project.id} />
      </DialogContent>
    </Dialog>
  );
}
