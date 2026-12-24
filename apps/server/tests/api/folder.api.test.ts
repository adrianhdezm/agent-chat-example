import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { folderListingSchema } from '@cortex/protocol';

import { type TestServer, startTestServer } from '../utils/test-server.ts';

describe('folder API', () => {
  let server: TestServer;
  beforeEach(async () => {
    server = await startTestServer();
  });
  afterEach(async () => {
    await server.close();
  });

  const get = (query: string) => fetch(`${server.baseUrl}/api/folders${query}`);

  it('lists what is in a folder', async () => {
    const response = await get('?folder=/');

    expect(response.status).toBe(200);
    expect(folderListingSchema.parse(await response.json())).toMatchObject({ folder: '/', parent: null });
  });

  it('answers 409 for one that is not there, and 400 for one that is not whole', async () => {
    expect((await get('?folder=/nowhere')).status).toBe(409);
    expect((await get('?folder=code')).status).toBe(400);
  });
});
