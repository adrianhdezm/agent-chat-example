import { type HarnessChanges, type HarnessId, type Harnesses, harnessesSchema } from '@cortex/protocol';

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

  /** Has the server try every login again, and gives how each stands by then. */
  check(): Promise<Harnesses> {
    return this.#http.post('/api/harnesses/check', harnessesSchema);
  }

  /** Changes a default, and gives every harness: one that becomes the default takes the place of another. */
  update(harnessId: HarnessId, changes: HarnessChanges): Promise<Harnesses> {
    return this.#http.patch(`/api/harnesses/${harnessId}`, harnessesSchema, changes);
  }
}
