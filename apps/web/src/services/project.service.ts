import { type NewProject, type Project, projectSchema } from '@cortex/protocol';

import { type HttpClient, httpClient } from '~/lib/http-client';

/** What can be asked about projects. */
export class ProjectService {
  readonly #http: HttpClient;

  constructor(http: HttpClient = httpClient) {
    this.#http = http;
  }

  list(): Promise<Project[]> {
    return this.#http.get('/api/projects', projectSchema.array());
  }

  create(input: NewProject): Promise<Project> {
    return this.#http.post('/api/projects', projectSchema, input);
  }

  rename(projectId: string, name: string): Promise<Project> {
    return this.#http.patch(`/api/projects/${projectId}`, projectSchema, { name });
  }

  /** Deletes the project with its threads. */
  delete(projectId: string): Promise<void> {
    return this.#http.delete(`/api/projects/${projectId}`);
  }
}
