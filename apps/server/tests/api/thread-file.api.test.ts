import { existsSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MAX_FILE_BYTES, threadFileSchema } from '@cortex/protocol';

import { seedThread } from '../utils/test-db.ts';
import { TestRepositories } from '../utils/test-repositories.ts';
import { type TestServer, startTestServer } from '../utils/test-server.ts';

const UNKNOWN_ID = '7d8f7a52-5f0e-4d5e-9a3b-0c5f2d1e8a11';

describe('thread file API', () => {
  let repositories: TestRepositories;
  let server: TestServer;
  let threadId: string;
  beforeEach(async () => {
    repositories = new TestRepositories();
    server = await startTestServer(repositories);
    threadId = seedThread(server.daos).id;
  });
  afterEach(async () => {
    await server.close();
    repositories.remove();
  });

  const urlOf = (id = '', thread = threadId): string => `${server.baseUrl}/api/threads/${thread}/files${id && `/${id}`}`;
  const upload = (name: string, body: string | Uint8Array<ArrayBuffer>, type = 'text/plain', thread = threadId): Promise<Response> =>
    fetch(`${urlOf('', thread)}?${new URLSearchParams({ name }).toString()}`, { method: 'POST', headers: { 'Content-Type': type }, body });
  const add = async (name: string, body: string | Uint8Array<ArrayBuffer>, type?: string) => {
    const response = await upload(name, body, type);
    expect(response.status).toBe(201);
    return threadFileSchema.parse(await response.json());
  };

  it('keeps a file as it came, also JSON, gives it back, and deletes it', async () => {
    const file = await add('data ä.json', '{ "a": ', 'application/json; charset=utf-8');
    expect(file).toMatchObject({ filename: 'data ä.json', contentType: 'application/json', size: 7 });

    const read = await fetch(urlOf(file.id));
    expect(await read.text()).toBe('{ "a": ');

    expect((await fetch(urlOf(file.id), { method: 'DELETE' })).status).toBe(204);
    expect((await fetch(urlOf(file.id))).status).toBe(404);
  });

  it('keeps an empty file, and two of one name apart', async () => {
    const [empty, other] = [await add('a.txt', ''), await add('a.txt', 'a')];

    expect(empty.size).toBe(0);
    expect(await (await fetch(urlOf(other.id))).text()).toBe('a');
  });

  it.each(['image/png', 'text/html; charset=utf-8', 'image/svg+xml'])(
    'has %s downloaded as what it is, so that none runs as a page',
    async (type) => {
      const file = await add('a.x', 'content', type);

      const { headers } = await fetch(urlOf(file.id));

      expect(headers.get('Content-Type')).toBe(type);
      expect(headers.get('Content-Disposition')).toBe('attachment; filename=a.x');
      expect(headers.get('X-Content-Type-Options')).toBe('nosniff');
      expect(headers.get('Content-Security-Policy')).toBe("default-src 'none'; style-src 'unsafe-inline'; sandbox");
    }
  );

  it('deletes no file that was sent, and has none left once the thread is gone', async () => {
    const file = await add('a.txt', 'a');
    const folder = path.join(repositories.agentFolders[0] ?? '', '.files', threadId);
    server.services.open(threadId).send('Read it', { fileIds: [file.id] });

    const refused = await fetch(urlOf(file.id), { method: 'DELETE' });
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual({ status: 'error', message: 'a.txt was sent already.' });

    expect(existsSync(folder)).toBe(true);
    await fetch(`${server.baseUrl}/api/threads/${threadId}`, { method: 'DELETE' });
    await vi.waitFor(() => {
      expect(existsSync(folder)).toBe(false);
    });
  });

  it('answers 404 for a file of another thread', async () => {
    const file = await add('a.txt', 'a');
    const other = seedThread(server.daos).id;

    expect((await fetch(urlOf(file.id, other))).status).toBe(404);
    expect((await fetch(urlOf(file.id, other), { method: 'DELETE' })).status).toBe(404);
  });

  it.each([
    ['a path for a name', () => upload('../a.txt', 'a'), 400, 'Invalid file name'],
    ['a thread id that is none', () => upload('a.txt', 'a', 'text/plain', '1'), 400, 'Invalid thread id'],
    ['a thread that is not there', () => upload('a.txt', 'a', 'text/plain', UNKNOWN_ID), 404, 'Thread not found'],
    ['a file that is too large', () => upload('a.txt', new Uint8Array(MAX_FILE_BYTES + 1)), 413, 'The file is larger than 25 MB']
  ])('refuses to upload with %s', async (_case, request, status, message) => {
    const response = await request();

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ status: 'error', message });
  });

  it('refuses a file that does not say its size', async () => {
    const body = new Blob(['a']).stream();

    const response = await fetch(`${urlOf()}?name=a.txt`, { method: 'POST', body, duplex: 'half' });

    expect(response.status).toBe(411);
  });

  it.each(['GET', 'DELETE'])('answers 400 to a %s of an id that is none', async (method) => {
    const response = await fetch(urlOf('1'), { method });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ status: 'error', message: 'Invalid file id' });
  });
});
