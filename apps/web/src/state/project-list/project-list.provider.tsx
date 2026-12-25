import { type ReactNode, useCallback, useMemo, useReducer } from 'react';

import type { NewProject, ServerEvent } from '@cortex/protocol';

import { t } from '~/i18n/i18n';
import { failed, succeeded } from '~/lib/action-result';
import { showError } from '~/lib/error-toast';
import { reasonOf } from '~/lib/http-error';
import { ProjectService } from '~/services/project.service';
import { ProjectListActionsContext, ProjectListContext } from '~/state/project-list/project-list.context';
import { emptyProjectList, projectListReducer } from '~/state/project-list/project-list.reducer';
import { useRepositoryActions } from '~/state/project-list/project-list.repositories';
import { refreshList } from '~/state/refresh-lists';
import { useServerEvent } from '~/state/server-connection/server-connection.context';
import { useListRefresh } from '~/state/use-list-refresh';

const REFRESH_EVENTS: readonly ServerEvent['type'][] = ['connected', 'projects_changed'];

const projectService = new ProjectService();

async function loadProjects() {
  const projects = await projectService.list();
  return { type: 'loaded' as const, projects };
}

/** Holds the projects and the requests that change them, and reads them again when the server says they changed. */
export function ProjectListProvider({ children }: { readonly children: ReactNode }) {
  const [state, dispatch] = useReducer(projectListReducer, emptyProjectList);
  const { refresh, markChanged } = useListRefresh(loadProjects, dispatch, t('projects.loadError'));

  useServerEvent((event) => {
    if (REFRESH_EVENTS.includes(event.type)) {
      void refreshList({ status: state.status, refresh });
    }
  });

  // What asks for this or the next says why it could not, so neither shows a toast.
  const create = useCallback(
    async (input: NewProject) => {
      try {
        const project = await projectService.create(input);
        markChanged();
        dispatch({ type: 'saved', project });
        return succeeded(project);
      } catch (err) {
        console.error('Could not create the project', err);
        return failed(reasonOf(err, t('projects.createError')));
      }
    },
    [markChanged]
  );

  const rename = useCallback(
    async (projectId: string, name: string) => {
      try {
        const project = await projectService.rename(projectId, name);
        markChanged();
        dispatch({ type: 'saved', project });
        return succeeded();
      } catch (err) {
        console.error('Could not rename the project', err);
        return failed(reasonOf(err, t('projects.renameError')));
      }
    },
    [markChanged]
  );

  const remove = useCallback(
    async (projectId: string) => {
      try {
        await projectService.delete(projectId);
        markChanged();
        dispatch({ type: 'deleted', projectId });
        return succeeded();
      } catch (err) {
        console.error('Could not delete the project', err);
        showError(t('projects.deleteError'));
        return failed(t('projects.deleteError'));
      }
    },
    [markChanged]
  );

  const fold = useCallback((projectId: string, isFolded: boolean) => {
    dispatch({ type: 'folded', projectId, isFolded });
  }, []);

  const repos = useRepositoryActions(refresh);
  const actions = useMemo(() => ({ refresh, create, rename, remove, fold, ...repos }), [refresh, create, rename, remove, fold, repos]);

  return (
    <ProjectListContext value={state}>
      <ProjectListActionsContext value={actions}>{children}</ProjectListActionsContext>
    </ProjectListContext>
  );
}
