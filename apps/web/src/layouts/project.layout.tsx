import { FolderIcon } from 'lucide-react';
import { useReducer } from 'react';
import { Link, NavLink, Navigate, Outlet, useParams } from 'react-router';

import { LoadError } from '~/components/load-error';
import { NoticePage } from '~/components/notice';
import { PageHeader } from '~/components/page-header';
import { ProjectNotFoundPicture } from '~/components/pictures';
import { buttonVariants } from '~/components/ui/button';
import { Skeleton } from '~/components/ui/skeleton';
import { t } from '~/i18n/i18n';
import { cn } from '~/lib/utils';
import { pathOfProject, pathOfProjectUsage } from '~/paths';
import { useProjectList, useProjectListActions } from '~/state/project-list/project-list.context';

const TABS = [
  { pathOf: pathOfProject, name: 'common.general' },
  { pathOf: pathOfProjectUsage, name: 'projects.usage' }
] as const;

function ProjectTabs({ projectId }: { readonly projectId: string }) {
  return (
    <nav aria-label={t('projects.one')} className="flex gap-1 self-center rounded-full bg-muted p-1">
      {TABS.map(({ pathOf, name }) => (
        <NavLink
          key={name}
          to={pathOf(projectId)}
          end
          className={({ isActive }) =>
            cn(
              'min-w-24 rounded-full px-4 py-1.5 text-center text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
              isActive ? 'bg-background font-medium shadow-sm ring-1 ring-foreground/10' : 'text-muted-foreground hover:text-foreground'
            )
          }
        >
          {t(name)}
        </NavLink>
      ))}
    </nav>
  );
}

/**
 * What every part of a project has around it: its name, and the links to the parts. Each part is given the project, as the context of
 * the `Outlet`, and is drawn only while there is one. One that is deleted while it is open leads to the start.
 */
export function ProjectLayout() {
  const { projectId } = useParams();
  const { status, projects, error } = useProjectList();
  const { refresh } = useProjectListActions();
  const project = projects.find(({ id }) => id === projectId);
  // Tells a project that was here until now from one that never was.
  const [shownId, setShownId] = useReducer((_shownId: string | null, next: string) => next, null);
  if (project && project.id !== shownId) {
    setShownId(project.id);
  }
  if (!project && status === 'ready') {
    return projectId === shownId ? (
      <Navigate to="/" replace />
    ) : (
      <NoticePage picture={<ProjectNotFoundPicture />} title={t('projects.notFound')} description={t('common.maybeDeleted')}>
        <Link to="/" className={buttonVariants()}>
          {t('common.goToStart')}
        </Link>
      </NoticePage>
    );
  }
  return (
    <>
      <PageHeader>
        <nav aria-label={t('common.breadcrumb')} className="min-w-0 flex-1 truncate text-sm">
          {/* No link: no page lists the projects, the sidebar does. */}
          <span className="text-muted-foreground">{t('common.projects')}</span>
          {project && <span aria-current="page"> / {project.name}</span>}
        </nav>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-4 sm:p-6">
          {project && (
            <>
              <div className="flex flex-col items-center gap-3 pt-2">
                <span className="flex size-16 items-center justify-center rounded-full bg-muted">
                  <FolderIcon aria-hidden="true" className="size-7 text-muted-foreground" />
                </span>
                <h1 className="max-w-full text-center text-lg font-medium wrap-anywhere">{project.name}</h1>
              </div>
              <ProjectTabs projectId={project.id} />
              {/* Another project is another page: nothing typed for the one is left for the other. */}
              <div key={project.id} className="flex min-w-0 flex-col gap-6">
                <Outlet context={project} />
              </div>
            </>
          )}
          {!project && status === 'loading' && (
            <div role="status" className="flex flex-col gap-4">
              <span className="sr-only">{t('projects.loadingOne')}</span>
              <Skeleton className="mx-auto size-16 rounded-full" />
              <Skeleton className="h-64" />
            </div>
          )}
          {!project && error !== null && <LoadError error={error} onRetry={refresh} />}
        </div>
      </div>
    </>
  );
}
