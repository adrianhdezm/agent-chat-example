import { type ThreadFile, threadFileSchema } from '@cortex/protocol';

import { type HttpClient, httpClient } from '~/lib/http-client';

/** What can be asked about the files that go with the messages of a thread. */
export class ThreadFileService {
  readonly #http: HttpClient;

  constructor(http: HttpClient = httpClient) {
    this.#http = http;
  }

  /** Gives a thread a file, for a message to be sent with. */
  add(threadId: string, file: File, signal: AbortSignal): Promise<ThreadFile> {
    return this.#http.upload(`/api/threads/${threadId}/files`, threadFileSchema, { file, query: { name: file.name }, signal });
  }

  /** Takes out one that went with no message. */
  delete(threadId: string, id: string): Promise<void> {
    return this.#http.delete(`/api/threads/${threadId}/files/${id}`);
  }
}
