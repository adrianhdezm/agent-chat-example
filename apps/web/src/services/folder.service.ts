import { type FolderListing, folderListingSchema } from '@cortex/protocol';

import { type HttpClient, httpClient } from '~/lib/http-client';

/** What can be asked about the folders of the machine the server runs on. */
export class FolderService {
  readonly #http: HttpClient;

  constructor(http: HttpClient = httpClient) {
    this.#http = http;
  }

  list(folder: string): Promise<FolderListing> {
    return this.#http.get('/api/folders', folderListingSchema, { folder });
  }
}
