import { type NewRepository, type Repository, type RepositoryChanges, repositorySchema } from '@cortex/protocol';

import { type HttpClient, httpClient } from '~/lib/http-client';

/** What can be asked about the repositories a project is connected to. They are read with the project. */
export class RepositoryService {
  readonly #http: HttpClient;

  constructor(http: HttpClient = httpClient) {
    this.#http = http;
  }

  /** One from GitHub is given back while it is cloned. */
  connect(projectId: string, input: NewRepository): Promise<Repository> {
    return this.#http.post(`/api/projects/${projectId}/repositories`, repositorySchema, input);
  }

  update(projectId: string, repositoryId: string, changes: RepositoryChanges): Promise<Repository> {
    return this.#http.patch(`/api/projects/${projectId}/repositories/${repositoryId}`, repositorySchema, changes);
  }

  /** Clones one again that could not be. */
  retry(projectId: string, repositoryId: string): Promise<Repository> {
    return this.#http.post(`/api/projects/${projectId}/repositories/${repositoryId}/retry`, repositorySchema);
  }

  /** Lets go of a repository. Its folder stays. */
  disconnect(projectId: string, repositoryId: string): Promise<void> {
    return this.#http.delete(`/api/projects/${projectId}/repositories/${repositoryId}`);
  }
}
