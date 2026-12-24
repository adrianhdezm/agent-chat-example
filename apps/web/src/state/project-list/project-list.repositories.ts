import { useMemo } from 'react';

import type { NewRepository, RepositoryChanges } from '@cortex/protocol';

import { type ActionResult, failed, succeeded } from '~/lib/action-result';
import { showError } from '~/lib/error-toast';
import { reasonOf } from '~/lib/http-error';
import { RepositoryService } from '~/services/repository.service';

const repositoryService = new RepositoryService();

/** What changes the repositories of a project. */
export interface RepositoryActions {
  /** Its form says why it failed. */
  readonly connectRepository: (projectId: string, input: NewRepository) => Promise<ActionResult>;
  /** Its form says why it failed. */
  readonly updateRepository: (projectId: string, repositoryId: string, changes: RepositoryChanges) => Promise<ActionResult>;
  /** Clones one again that could not be. */
  readonly retryRepository: (projectId: string, repositoryId: string) => Promise<ActionResult>;
  /** Lets go of one. Its folder stays. */
  readonly disconnectRepository: (projectId: string, repositoryId: string) => Promise<ActionResult>;
}

/** The actions for the repositories, after each of which the projects are read again: they come with those. */
export function useRepositoryActions(refresh: () => Promise<ActionResult>): RepositoryActions {
  return useMemo(() => {
    const change = async (request: () => Promise<unknown>, otherwise: string): Promise<ActionResult> => {
      try {
        await request();
      } catch (err) {
        console.error(otherwise, err);
        return failed(reasonOf(err, otherwise));
      }
      await refresh();
      return succeeded();
    };
    const changeOrShow = async (request: () => Promise<unknown>, otherwise: string): Promise<ActionResult> => {
      const result = await change(request, otherwise);
      if (!result.ok) {
        showError(result.message);
      }
      return result;
    };
    return {
      connectRepository: (projectId, input) =>
        change(() => repositoryService.connect(projectId, input), 'Could not connect the repository'),
      updateRepository: (projectId, repositoryId, changes) =>
        change(() => repositoryService.update(projectId, repositoryId, changes), 'Could not change the setup command'),
      retryRepository: (projectId, repositoryId) =>
        changeOrShow(() => repositoryService.retry(projectId, repositoryId), 'Could not clone the repository again'),
      disconnectRepository: (projectId, repositoryId) =>
        changeOrShow(() => repositoryService.disconnect(projectId, repositoryId), 'Could not disconnect the repository')
    };
  }, [refresh]);
}
