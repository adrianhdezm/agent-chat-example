import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { type TestServer, startTestServer } from '../utils/test-server.ts';

describe('health API', () => {
  let server: TestServer;
  beforeEach(async () => {
    server = await startTestServer();
  });
  afterEach(() => server.close());

  it('says the server is up', async () => {
    const response = await fetch(`${server.baseUrl}/health`);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: 'ok' });
  });
});
