import { type AccessToken, type AccessTokenChanges, type NewAccessToken, accessTokenSchema } from '@cortex/protocol';

import { type HttpClient, httpClient } from '~/lib/http-client';

/** What can be asked about tokens. */
export class AccessTokenService {
  readonly #http: HttpClient;

  constructor(http: HttpClient = httpClient) {
    this.#http = http;
  }

  list(): Promise<AccessToken[]> {
    return this.#http.get('/api/access-tokens', accessTokenSchema.array());
  }

  create(input: NewAccessToken): Promise<AccessToken> {
    return this.#http.post('/api/access-tokens', accessTokenSchema, input);
  }

  update(tokenId: string, changes: AccessTokenChanges): Promise<AccessToken> {
    return this.#http.patch(`/api/access-tokens/${tokenId}`, accessTokenSchema, changes);
  }

  delete(tokenId: string): Promise<void> {
    return this.#http.delete(`/api/access-tokens/${tokenId}`);
  }
}
