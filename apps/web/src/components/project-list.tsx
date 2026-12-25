import { LoadError } from '~/components/load-error';
import { NewProjectDialog } from '~/components/new-project-dialog';
import { ProjectListItem } from '~/components/project-list-item';
import { SidebarGroup, SidebarGroupLabel, SidebarMenu, SidebarMenuSkeleton } from '~/components/ui/sidebar';
import { t } from '~/i18n/i18n';
import { useProjectList, useProjectListActions } from '~/state/project-list/project-list.context';

interface ProjectListProps {
  /** Starts a thread in the project. */
  readonly onCreate: (projectId: string) => void;
}

/** The projects in the sidebar, each with its threads. */
export function ProjectList({ onCreate }: ProjectListProps) {
  const { status, projects, error } = useProjectList();
  const { refresh } = useProjectListActions();
  return (
    <nav aria-label={t('common.projects')}>
      <SidebarGroup>
        <SidebarGroupLabel>{t('common.projects')}</SidebarGroupLabel>
        <NewProjectDialog />
        {status === 'loading' && (
          <div role="status">
            <span className="sr-only">{t('projects.loading')}</span>
            <SidebarMenuSkeleton />
          </div>
        )}
        {error !== null && <LoadError error={error} onRetry={refresh} />}
        {status === 'ready' && projects.length === 0 && <p className="px-2 py-1 text-sm text-muted-foreground">{t('projects.empty')}</p>}
        <SidebarMenu className="gap-0.5">
          {projects.map((project) => (
            <ProjectListItem
              key={project.id}
              project={project}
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
