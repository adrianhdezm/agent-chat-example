import {
  type NewThread,
  type PushPullRequest,
  type RepositoryDiff,
  type Thread,
  repositoryDiffSchema,
  threadSchema
} from '@cortex/protocol';

import { type HttpClient, httpClient } from '~/lib/http-client';

/** What can be asked about threads. */
export class ThreadService {
  readonly #http: HttpClient;

  constructor(http: HttpClient = httpClient) {
    this.#http = http;
  }

  list(): Promise<Thread[]> {
    return this.#http.get('/api/threads', threadSchema.array());
  }

  /** What a thread changed in each of its repositories. */
  diff(threadId: string): Promise<RepositoryDiff[]> {
    return this.#http.get(`/api/threads/${threadId}/diff`, repositoryDiffSchema.array());
  }

  /** Pushes what is committed, up to the commit that was shown, and opens the pull request when it is not open yet. */
  pushPullRequest(threadId: string, input: PushPullRequest): Promise<void> {
    return this.#http.send('POST', `/api/threads/${threadId}/pull-requests`, input);
  }

  create(input: NewThread = {}): Promise<Thread> {
    return this.#http.post('/api/threads', threadSchema, input);
  }

  rename(threadId: string, title: string): Promise<Thread> {
    return this.#http.patch(`/api/threads/${threadId}`, threadSchema, { title });
  }

  delete(threadId: string): Promise<void> {
    return this.#http.delete(`/api/threads/${threadId}`);
  }
}
