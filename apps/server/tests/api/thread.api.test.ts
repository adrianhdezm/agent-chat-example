import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { threadSchema } from '@agent-chat/shared';

import { type TestServer, startTestServer } from '../utils/test-server.ts';

const UNKNOWN_ID = '7d8f7a52-5f0e-4d5e-9a3b-0c5f2d1e8a11';

describe('thread API', () => {
  let server: TestServer;
  beforeEach(async () => {
    server = await startTestServer();
  });
  afterEach(() => server.close());

  it('creates a thread without a body, then lists, reads and deletes it', async () => {
    const created = await fetch(`${server.baseUrl}/api/threads`, { method: 'POST' });
    expect(created.status).toBe(201);
    const thread = threadSchema.parse(await created.json());
    expect(thread.title).toBe('New Thread');

    expect(await (await fetch(`${server.baseUrl}/api/threads`)).json()).toEqual([thread]);
    expect(await (await fetch(`${server.baseUrl}/api/threads/${thread.id}`)).json()).toEqual(thread);
    expect(await (await fetch(`${server.baseUrl}/api/threads/${thread.id}/messages`)).json()).toEqual([]);

    expect((await fetch(`${server.baseUrl}/api/threads/${thread.id}`, { method: 'DELETE' })).status).toBe(204);
    expect(await (await fetch(`${server.baseUrl}/api/threads`)).json()).toEqual([]);
  });

  it.each([
    ['GET', `/api/threads/${UNKNOWN_ID}`, 404, 'Thread not found'],
    ['GET', `/api/threads/${UNKNOWN_ID}/messages`, 404, 'Thread not found'],
    ['DELETE', `/api/threads/${UNKNOWN_ID}`, 404, 'Thread not found'],
    ['GET', '/api/threads/1', 400, 'Invalid thread id'],
    ['GET', '/api/nothing', 404, 'Not Found: GET /api/nothing']
  ])('answers %s %s with %i in the standard error body', async (method, path, status, message) => {
    const response = await fetch(`${server.baseUrl}${path}`, { method });

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ status: 'error', message });
  });

  it.each([
    ['an unknown field', '{"name":"x"}'],
    ['malformed JSON', '{']
  ])('answers 400 to a thread with %s', async (_case, body) => {
    const response = await fetch(`${server.baseUrl}/api/threads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ status: 'error' });
  });

  it('refuses a page from another site', async () => {
    const response = await fetch(`${server.baseUrl}/api/threads`, { method: 'POST', headers: { Origin: 'https://evil.example' } });

    expect(response.status).toBe(403);
    expect(server.store.listThreads()).toEqual([]);
  });
});
