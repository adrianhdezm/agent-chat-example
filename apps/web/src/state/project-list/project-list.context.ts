import type { NewProject, Project } from '@cortex/protocol';

import type { ActionResult } from '~/lib/action-result';
import { createStateContext } from '~/state/create-state-context';
import type { ProjectListState } from '~/state/project-list/project-list.reducer';
import type { RepositoryActions } from '~/state/project-list/project-list.repositories';

/**
 * What changes the projects. The same functions for as long as the provider is there. Each request says how it ended; the provider
 * has shown why it failed, but for `refresh`, whose list says it, and `create`, `rename` and
 * `connectRepository`, where what asked does.
 */
export interface ProjectListActions extends RepositoryActions {
  readonly refresh: () => Promise<ActionResult>;
  readonly create: (input: NewProject) => Promise<ActionResult<Project>>;
  readonly rename: (projectId: string, name: string) => Promise<ActionResult>;
  /** Deletes the project with its threads. */
  readonly remove: (projectId: string) => Promise<ActionResult>;
  /** Folds the threads of a project away, or shows them again. */
  readonly fold: (projectId: string, isFolded: boolean) => void;
}

/** The projects, from the nearest `ProjectListProvider`. */
export const [ProjectListContext, useProjectList] = createStateContext<ProjectListState>('useProjectList', 'ProjectListProvider');

/** What changes them, from the same provider. */
export const [ProjectListActionsContext, useProjectListActions] = createStateContext<ProjectListActions>(
  'useProjectListActions',
  'ProjectListProvider'
);
