import { ChevronRightIcon, FolderGit2Icon, FolderIcon, FolderOpenIcon, PlusIcon } from 'lucide-react';
import { type Ref, useReducer, useRef } from 'react';
import { Link } from 'react-router';

import { MAX_PROJECT_NAME_LENGTH, type Project, type Thread } from '@cortex/protocol';

import { RepositoriesDialog } from '~/components/repositories-dialog';
import { RowMenu } from '~/components/row-menu';
import { RowNameInput } from '~/components/row-name-input';
import { ThreadStatusDot } from '~/components/thread-status-dot';
import { CollapsibleTrigger } from '~/components/ui/collapsible';
import { DropdownMenuItem } from '~/components/ui/dropdown-menu';
import { SidebarMenuAction, SidebarMenuButton, useSidebar } from '~/components/ui/sidebar';
import { describeLoss } from '~/helpers/project.helper';
import { describeHidden } from '~/helpers/thread-status.helper';
import { useRowRename } from '~/hooks/use-row-rename';
import { t } from '~/i18n/i18n';
import { showError } from '~/lib/error-toast';
import { pathOfProject } from '~/paths';
import { useOpenThreadSummary } from '~/state/open-thread/open-thread.context';
import { useProjectListActions } from '~/state/project-list/project-list.context';
import { statusOfHidden } from '~/state/thread-list/thread-list.selectors';

interface ProjectRowProps {
  readonly project: Project;
  /** How many threads it has; null when that is not known. */
  readonly threadCount: number | null;
  /** Those of its threads that are folded away. */
  readonly hidden: readonly Thread[];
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

interface ProjectTriggerProps {
  readonly ref: Ref<HTMLButtonElement>;
  readonly name: string;
  /** Those of its threads that are folded away. */
  readonly hidden: readonly Thread[];
}

/**
 * The project's name, which folds its threads away or shows them. While they are folded away it says how many there are, and has the
 * dot of one whose agent works or has finished unseen.
 */
function ProjectTrigger({ ref, name, hidden }: ProjectTriggerProps) {
  const { isConnected } = useOpenThreadSummary();
  // Out of touch with the server, the page cannot know.
  const status = isConnected ? statusOfHidden(hidden) : null;

  return (
    <CollapsibleTrigger
      ref={ref}
      // Also what a screen reader says after the name.
      title={hidden.length > 0 ? describeHidden(hidden.length, status) : undefined}
      render={
        <SidebarMenuButton
          type="button"
          // The buttons at its end are only there while the pointer or the focus is on it, and until then the count is.
          className="font-medium group-has-data-[sidebar=menu-action]/menu-item:pr-14 md:not-group-hover/menu-item:not-group-focus-within/menu-item:pr-2!"
        />
      }
    >
      <ChevronRightIcon className="text-muted-foreground transition-transform group-aria-expanded/menu-button:rotate-90" />
      <FolderIcon className="text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">{name}</span>
      {status !== null && <ThreadStatusDot status={status} />}
      {hidden.length > 0 && (
        <span aria-hidden="true" className="shrink-0 text-xs font-normal text-muted-foreground tabular-nums">
          {hidden.length}
        </span>
      )}
    </CollapsibleTrigger>
  );
}

/**
 * The row of a project, in a `Collapsible`: it folds the threads away or shows them, starts one in it, and has a menu for the rest. While
 * they are folded away it says so: see `ProjectTrigger`.
 */
export function ProjectRow({ project, threadCount, hidden, onCreate, onDelete }: ProjectRowProps) {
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
          <ProjectTrigger ref={attachRow} name={project.name} hidden={hidden} />
          <SidebarMenuAction
            type="button"
            showOnHover
            aria-label={t('common.newThreadIn', { name: project.name })}
            className="right-7"
            onClick={onCreate}
          >
            <PlusIcon />
          </SidebarMenuAction>
        </>
      )}
      <RowMenu
        name={project.name}
        question={t('projects.deleteQuestion')}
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
          {t('projects.open')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onCreate}>
          <PlusIcon />
          {t('common.newThread')}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => {
            openRepositories(true);
          }}
        >
          <FolderGit2Icon />
          {t('common.repositories')}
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
