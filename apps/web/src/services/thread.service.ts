import { type NewThread, type Thread, threadSchema } from '@cortex/protocol';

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
