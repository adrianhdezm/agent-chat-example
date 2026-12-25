import { ChevronRightIcon, FolderGit2Icon, FolderIcon, FolderOpenIcon, PlusIcon } from 'lucide-react';
import { useReducer, useRef } from 'react';
import { Link } from 'react-router';

import { MAX_PROJECT_NAME_LENGTH, type Project } from '@cortex/protocol';

import { RepositoriesDialog } from '~/components/repositories-dialog';
import { RowMenu } from '~/components/row-menu';
import { RowNameInput } from '~/components/row-name-input';
import { CollapsibleTrigger } from '~/components/ui/collapsible';
import { DropdownMenuItem } from '~/components/ui/dropdown-menu';
import { SidebarMenuAction, SidebarMenuButton, useSidebar } from '~/components/ui/sidebar';
import { describeLoss } from '~/helpers/project.helper';
import { useRowRename } from '~/hooks/use-row-rename';
import { showError } from '~/lib/error-toast';
import { pathOfProject } from '~/paths';
import { useProjectListActions } from '~/state/project-list/project-list.context';

interface ProjectRowProps {
  readonly project: Project;
  /** How many threads it has; null when that is not known. */
  readonly threadCount: number | null;
  /** Starts a thread in it. */
  readonly onCreate: () => void;
  /** Called once deleting it is confirmed. */
  readonly onDelete: () => void;
}

/** The project's name as it is changed in its row. The field closes also when it cannot be, so a toast says why. */
function ProjectNameInput({ project, onClose }: { readonly project: Project; readonly onClose: () => void }) {
  const { rename } = useProjectListActions();

  const handleRename = async (name: string): Promise<void> => {
    const result = await rename(project.id, name);
    if (!result.ok) {
      showError(result.message);
    }
  };

  return (
    <RowNameInput name={project.name} maxLength={MAX_PROJECT_NAME_LENGTH} onRename={handleRename} onClose={onClose}>
      <FolderIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
    </RowNameInput>
  );
}

/** The row of a project, in a `Collapsible`: it folds the threads away or shows them, starts one in it, and has a menu for the rest. */
export function ProjectRow({ project, threadCount, onCreate, onDelete }: ProjectRowProps) {
  const { setOpenMobile } = useSidebar();
  const [isRepositoriesOpen, openRepositories] = useReducer((_isOpen: boolean, next: boolean) => next, false);
  const rowRef = useRef<HTMLDivElement>(null);
  const { isRenaming, startRename, endRename, attachRow } = useRowRename(rowRef);

  return (
    // The group is this row and not the project's whole item: the buttons of each thread in it would show with those of the project.
    <div ref={rowRef} className="group/menu-item relative">
      {isRenaming ? (
        <ProjectNameInput project={project} onClose={endRename} />
      ) : (
        <>
          <CollapsibleTrigger
            ref={attachRow}
            render={<SidebarMenuButton type="button" className="font-medium group-has-data-[sidebar=menu-action]/menu-item:pr-14" />}
          >
            <ChevronRightIcon className="text-muted-foreground transition-transform group-aria-expanded/menu-button:rotate-90" />
            <FolderIcon className="text-muted-foreground" />
            <span>{project.name}</span>
          </CollapsibleTrigger>
          <SidebarMenuAction type="button" showOnHover aria-label={`New thread in ${project.name}`} className="right-7" onClick={onCreate}>
            <PlusIcon />
          </SidebarMenuAction>
        </>
      )}
      <RowMenu
        name={project.name}
        question="Delete this project?"
        loss={describeLoss(project, threadCount)}
        isHidden={isRenaming}
        onRename={startRename}
        onDelete={onDelete}
      >
        <DropdownMenuItem
          render={<Link to={pathOfProject(project.id)} />}
          onClick={() => {
            setOpenMobile(false);
          }}
        >
          <FolderOpenIcon />
          Open project
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onCreate}>
          <PlusIcon />
          New thread
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => {
            openRepositories(true);
          }}
        >
          <FolderGit2Icon />
          Repositories
        </DropdownMenuItem>
      </RowMenu>
      <RepositoriesDialog
        project={project}
        isOpen={isRepositoriesOpen}
        onOpenChange={openRepositories}
        focusAfter={() => rowRef.current?.querySelector<HTMLElement>('[aria-haspopup=menu]') ?? null}
      />
    </div>
  );
}
