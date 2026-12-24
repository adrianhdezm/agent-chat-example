import { ChevronRightIcon, FolderIcon, PlusIcon } from 'lucide-react';
import { useRef } from 'react';

import { MAX_PROJECT_NAME_LENGTH, type Project } from '@cortex/protocol';

import { RowMenu } from '~/components/row-menu';
import { RowNameInput } from '~/components/row-name-input';
import { CollapsibleTrigger } from '~/components/ui/collapsible';
import { DropdownMenuItem } from '~/components/ui/dropdown-menu';
import { SidebarMenuAction, SidebarMenuButton } from '~/components/ui/sidebar';
import { describeLoss } from '~/helpers/project.helper';
import { useRowRename } from '~/hooks/use-row-rename';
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

/** The row of a project, in a `Collapsible`: it folds the threads away or shows them, starts one in it, and has a menu to rename or delete it. */
export function ProjectRow({ project, threadCount, onCreate, onDelete }: ProjectRowProps) {
  const { rename } = useProjectListActions();
  const rowRef = useRef<HTMLDivElement>(null);
  const { isRenaming, startRename, endRename, attachRow } = useRowRename(rowRef);

  return (
    // The group is this row and not the project's whole item: the buttons of each thread in it would show with those of the project.
    <div ref={rowRef} className="group/menu-item relative">
      {isRenaming ? (
        <RowNameInput
          name={project.name}
          maxLength={MAX_PROJECT_NAME_LENGTH}
          onRename={(name) => rename(project.id, name)}
          onClose={endRename}
        >
          <FolderIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        </RowNameInput>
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
        <DropdownMenuItem onClick={onCreate}>
          <PlusIcon />
          New thread
        </DropdownMenuItem>
      </RowMenu>
    </div>
  );
}
