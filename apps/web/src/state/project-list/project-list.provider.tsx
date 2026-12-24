import { type ReactNode, useCallback, useMemo, useReducer } from 'react';

import type { NewProject, ServerEvent } from '@cortex/protocol';

import { failed, succeeded } from '~/lib/action-result';
import { showError } from '~/lib/error-toast';
import { HttpError } from '~/lib/http-error';
import { refreshList } from '~/lib/refresh-lists';
import { ProjectService } from '~/services/project.service';
import { ProjectListActionsContext, ProjectListContext } from '~/state/project-list/project-list.context';
import { emptyProjectList, projectListReducer } from '~/state/project-list/project-list.reducer';
import { useRepositoryActions } from '~/state/project-list/project-list.repositories';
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
  const { refresh, markChanged } = useListRefresh(loadProjects, dispatch, 'Could not load the projects');

  useServerEvent((event) => {
    if (REFRESH_EVENTS.includes(event.type)) {
      void refreshList({ status: state.status, refresh });
    }
  });

  // Its form says why it could not, so it shows no toast.
  const create = useCallback(
    async (input: NewProject) => {
      try {
        const project = await projectService.create(input);
        markChanged();
        dispatch({ type: 'saved', project });
        return succeeded(project);
      } catch (err) {
        console.error('Could not create the project', err);
        return failed(err instanceof HttpError && err.status < 500 ? err.message : 'Could not create the project');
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
        // Its field is gone by then, so the toast says why, as for a name another project has.
        const message = err instanceof HttpError && err.status < 500 ? err.message : 'Could not rename the project';
        showError(message);
        return failed(message);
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
        showError('Could not delete the project');
        return failed('Could not delete the project');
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
