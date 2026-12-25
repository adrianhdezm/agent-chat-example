import { type Licenses, licensesSchema } from '@cortex/protocol';

import { type HttpClient, httpClient } from '~/lib/http-client';

/** What can be asked about licenses: a file beside the client, which `vite/licenses-plugin.ts` writes. */
export class LicenseService {
  readonly #http: HttpClient;

  constructor(http: HttpClient = httpClient) {
    this.#http = http;
  }

  read(): Promise<Licenses> {
    return this.#http.get('/licenses.json', licensesSchema);
  }
}
