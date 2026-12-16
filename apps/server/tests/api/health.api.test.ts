import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { type TestServer, startTestServer } from '../utils/test-server.ts';

describe('health API', () => {
  let server: TestServer;
  beforeEach(async () => {
    server = await startTestServer();
  });
  afterEach(() => server.close());

  it('says the server is up, and its database with it', async () => {
    const response = await fetch(`${server.baseUrl}/health`);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: 'ok', db: 'up' });
  });

  it('answers 503 when the database does not answer', async () => {
    server.daos.close();

    const response = await fetch(`${server.baseUrl}/health`);

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ status: 'error', message: 'Database connection failed' });
  });
});
