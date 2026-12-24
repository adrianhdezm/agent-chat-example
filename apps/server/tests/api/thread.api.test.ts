import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { harnessesSchema, threadSchema } from '@cortex/protocol';

import { seedThread } from '../utils/test-db.ts';
import { type TestServer, startTestServer } from '../utils/test-server.ts';

const UNKNOWN_ID = '7d8f7a52-5f0e-4d5e-9a3b-0c5f2d1e8a11';

describe('thread API', () => {
  let server: TestServer;
  beforeEach(async () => {
    server = await startTestServer();
  });
  afterEach(() => server.close());

  const rename = (id: string, body: unknown): Promise<Response> =>
    fetch(`${server.baseUrl}/api/threads/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });

  it('creates a thread without a body, then lists and deletes it', async () => {
    const created = await fetch(`${server.baseUrl}/api/threads`, { method: 'POST' });
    expect(created.status).toBe(201);
    const thread = threadSchema.parse(await created.json());
    expect(thread).toMatchObject({ title: 'New Thread', agent: { name: 'Claude', harness: 'claude' } });

    expect(await (await fetch(`${server.baseUrl}/api/threads`)).json()).toEqual([thread]);

    expect((await fetch(`${server.baseUrl}/api/threads/${thread.id}`, { method: 'DELETE' })).status).toBe(204);
    expect(await (await fetch(`${server.baseUrl}/api/threads`)).json()).toEqual([]);
    expect(server.removedFolders).toEqual([`/workspace/${thread.id}`]);
  });

  it('renames a thread to the title it is given, trimmed, in the list too', async () => {
    const { id } = seedThread(server.daos);

    const response = await rename(id, { title: '  Plans  ' });

    expect(response.status).toBe(200);
    const renamed = threadSchema.parse(await response.json());
    expect(renamed).toMatchObject({ id, title: 'Plans' });
    expect(await (await fetch(`${server.baseUrl}/api/threads`)).json()).toEqual([renamed]);
  });

  it.each([
    ['nothing for a thread without repositories', () => seedThread(server.daos).id, 200, []],
    ['404 for a thread that is not there', () => UNKNOWN_ID, 404, { status: 'error', message: 'Thread not found' }],
    ['400 for an id that is none', () => '1', 400, { status: 'error', message: 'Invalid thread id' }]
  ])('answers what a thread changed with %s', async (_case, id, status, body) => {
    const response = await fetch(`${server.baseUrl}/api/threads/${id()}/diff`);

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual(body);
  });

  it.each([
    ['a thread that is not there', UNKNOWN_ID, 404, 'Thread not found'],
    ['an id that is none', '1', 400, 'Invalid thread id']
  ])('answers renaming %s in the standard error body', async (_case, id, status, message) => {
    const response = await rename(id, { title: 'Plans' });

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ status: 'error', message });
  });

  it.each([
    ['a blank title', { title: '  ' }],
    ['a title over 200 characters', { title: 'x'.repeat(201) }],
    ['no title', {}],
    ['an unknown field', { title: 'Plans', status: 'working' }]
  ])('answers 400 to renaming a thread with %s, and keeps its title', async (_case, body) => {
    const thread = seedThread(server.daos, 'Notes');

    const response = await rename(thread.id, body);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ status: 'error', message: 'Invalid thread' });
    expect(server.daos.threadDao.get(thread)?.title).toBe('Notes');
  });

  it.each([
    ['DELETE', `/api/threads/${UNKNOWN_ID}`, 404, 'Thread not found'],
    ['DELETE', '/api/threads/1', 400, 'Invalid thread id'],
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

  it('lists the harnesses, which this server can run, and the one new threads run on', async () => {
    const response = await fetch(`${server.baseUrl}/api/harnesses`);

    expect(harnessesSchema.parse(await response.json())).toEqual({
      harnesses: [
        { id: 'claude', isAvailable: true, defaultModel: 'claude-opus-5-5' },
        { id: 'codex', isAvailable: true, defaultModel: 'gpt-6.1-sol' }
      ],
      defaultHarness: 'claude'
    });
  });

  it('answers 413 to a body over 400 kB', async () => {
    const response = await fetch(`${server.baseUrl}/api/threads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'x'.repeat(400 * 1024) })
    });

    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ status: 'error' });
  });

  it('answers 500 to an unexpected error without saying what it was', async () => {
    server.daos.db.select = () => {
      throw new Error('a secret path');
    };

    const response = await fetch(`${server.baseUrl}/api/threads`);

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ status: 'error', message: 'Internal Server Error' });
  });

  it('refuses a page from another site', async () => {
    const response = await fetch(`${server.baseUrl}/api/threads`, { method: 'POST', headers: { Origin: 'https://evil.example' } });

    expect(response.status).toBe(403);
    expect(server.daos.threadDao.listAll()).toEqual([]);
  });
});
