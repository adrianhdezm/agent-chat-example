import { type Harnesses, harnessesSchema } from '@cortex/protocol';

import { type HttpClient, httpClient } from '~/lib/http-client';

/** What can be asked about harnesses. */
export class HarnessService {
  readonly #http: HttpClient;

  constructor(http: HttpClient = httpClient) {
    this.#http = http;
  }

  list(): Promise<Harnesses> {
    return this.#http.get('/api/harnesses', harnessesSchema);
  }
}
