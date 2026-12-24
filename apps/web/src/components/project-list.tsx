import type { Thread } from '@cortex/protocol';

import { LoadError } from '~/components/load-error';
import { NewProjectDialog } from '~/components/new-project-dialog';
import { ProjectListItem } from '~/components/project-list-item';
import { SidebarGroup, SidebarGroupLabel, SidebarMenu, SidebarMenuSkeleton } from '~/components/ui/sidebar';
import { useProjectList, useProjectListActions } from '~/state/project-list/project-list.context';
import { threadsIn } from '~/state/thread-list/thread-list.selectors';

interface ProjectListProps {
  /** The threads to show, of every project: what the search found, while there is one. */
  readonly found: readonly Thread[];
  readonly isSearching: boolean;
  /** Starts a thread in the project. */
  readonly onCreate: (projectId: string) => void;
}

/** The projects in the sidebar, each with its threads. A search leaves only those it found a thread in. */
export function ProjectList({ found, isSearching, onCreate }: ProjectListProps) {
  const { status, projects, error } = useProjectList();
  const { refresh } = useProjectListActions();
  const rows = projects.map((project) => ({ project, shown: threadsIn(found, project.id) }));
  const shownRows = isSearching ? rows.filter(({ shown }) => shown.length > 0) : rows;

  if (isSearching && shownRows.length === 0) {
    return null;
  }
  return (
    <nav aria-label="Projects">
      <SidebarGroup>
        <SidebarGroupLabel>Projects</SidebarGroupLabel>
        <NewProjectDialog />
        {status === 'loading' && (
          <div role="status">
            <span className="sr-only">Loading projects</span>
            <SidebarMenuSkeleton />
          </div>
        )}
        {error !== null && <LoadError error={error} onRetry={refresh} />}
        {status === 'ready' && projects.length === 0 && <p className="px-2 py-1 text-sm text-muted-foreground">No projects yet</p>}
        <SidebarMenu className="gap-0.5">
          {shownRows.map(({ project, shown }) => (
            <ProjectListItem
              key={project.id}
              project={project}
              shown={shown}
              isSearching={isSearching}
              onCreate={() => {
                onCreate(project.id);
              }}
            />
          ))}
        </SidebarMenu>
      </SidebarGroup>
    </nav>
  );
}
