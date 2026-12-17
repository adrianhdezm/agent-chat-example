import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environmentSchema, threadSchema } from '@cortex/protocol';

import { TestClient } from '../utils/test-client.ts';
import { type TestServer, startTestServer } from '../utils/test-server.ts';

const shop = { name: 'Shop', repositories: ['https://github.com/me/app', 'you/app'], setupScript: 'pnpm install' };

describe('environment setup API', () => {
  let server: TestServer;
  beforeEach(async () => {
    server = await startTestServer();
  });
  afterEach(() => server.close());

  const send = (method: string, path: string, body?: unknown) =>
    fetch(`${server.baseUrl}/api${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
  const environmentFrom = async (response: Response) => environmentSchema.parse(await response.json());
  const environments = async () => environmentSchema.array().parse(await (await send('GET', '/environments')).json());
  const setUpEnds = async (id: string, setupStatus: 'ready' | 'failed') => {
    await vi.waitFor(async () => {
      expect((await environments()).find((environment) => environment.id === id)).toMatchObject({ setupStatus });
    });
  };

  it('looks the repositories up, saves them, and tries the setup out before threads can start', async () => {
    // Act
    const created = await environmentFrom(await send('POST', '/environments', shop));

    // Assert
    expect(created).toMatchObject({
      setupStatus: 'setting_up',
      repositories: [
        { fullName: 'me/app', folder: 'app', mainBranch: 'main' },
        { fullName: 'you/app', folder: 'you-app', mainBranch: 'main' }
      ]
    });
    await setUpEnds(created.id, 'ready');
    expect(server.places.scripts).toMatchObject([{ script: 'pnpm install' }]);
    expect(server.places.removed).toEqual([server.places.scripts[0]?.cwd]);
  });

  it('takes one of the same name from a GitHub Enterprise server, in a folder of its own', async () => {
    const repositories = ['me/app', 'https://github.example.com/me/app'];

    const created = await environmentFrom(await send('POST', '/environments', { name: 'Shop', repositories }));

    expect(created.repositories).toMatchObject([
      { fullName: 'me/app', folder: 'app' },
      { fullName: 'github.example.com/me/app', folder: 'github.example.com-me-app' }
    ]);
    await setUpEnds(created.id, 'ready');
  });

  it('says why the setup failed, and tries again when asked', async () => {
    server.places.scriptResult = { isOk: false, output: 'no such command' };
    const { id } = await environmentFrom(await send('POST', '/environments', shop));
    await setUpEnds(id, 'failed');
    expect((await environments()).at(-1)?.setupError).toBe('The setup script failed.\nno such command');

    server.places.scriptResult = { isOk: true, output: '' };
    const again = await send('POST', `/environments/${id}/setup`);

    expect(again.status).toBe(202);
    expect(await again.json()).toMatchObject({ setupStatus: 'setting_up', setupError: '' });
    await setUpEnds(id, 'ready');
  });

  it('sets up again only when a repository is added or the script changes', async () => {
    const { id } = await environmentFrom(await send('POST', '/environments', { ...shop, repositories: ['me/app'] }));
    await setUpEnds(id, 'ready');
    const change = async (changes: unknown) => (await environmentFrom(await send('PATCH', `/environments/${id}`, changes))).setupStatus;

    expect(await change({ description: 'The shop.', repositories: ['me/app'] })).toBe('ready');
    expect(await change({ repositories: ['me/app', 'me/docs'] })).toBe('setting_up');
    await setUpEnds(id, 'ready');
    expect(await change({ repositories: ['me/docs'] })).toBe('ready');
    expect(await change({ setupScript: 'pnpm build' })).toBe('setting_up');
    expect(await change({ repositories: [] })).toBe('ready');
  });

  it.each([
    ['a repository there is not', { status: 'ready', account: 'me' }, 'me/nowhere is not there, or the account of gh may not see it'],
    ['no gh', { status: 'not_installed' }, 'Repositories need gh, which is not installed: https://cli.github.com'],
    ['no login', { status: 'logged_out' }, 'gh has no login for github.com: run "gh auth login --hostname github.com" in a terminal'],
    ['no connection', { status: 'unreachable' }, 'github.com does not answer. Try again later']
  ] as const)('saves nothing with %s', async (_case, status, message) => {
    server.places.gitHubStatus = status;

    const refused = await send('POST', '/environments', { name: 'Shop', repositories: ['me/app', 'me/nowhere'] });

    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ message });
    expect(await environments()).toHaveLength(1);
    expect((await send('POST', '/environments', { name: 'Shop' })).status).toBe(201);
  });

  it('says what GitHub has: the account, a repository, and the branches to start on', async () => {
    const { id } = await environmentFrom(await send('POST', '/environments', shop));

    expect(await (await send('GET', '/github/status')).json()).toEqual({ status: 'ready', account: 'me' });
    expect(await (await send('GET', '/github/repositories/you/app')).json()).toMatchObject({ canPush: false });
    const onServer = await send('GET', '/github/repositories/me/app?host=github.example.com');
    expect(await onServer.json()).toMatchObject({ fullName: 'github.example.com/me/app' });
    expect((await send('GET', '/github/repositories/me/app?host=127.0.0.1')).status).toBe(400);
    expect((await send('GET', '/github/status?host=a%20b')).status).toBe(400);
    expect((await send('GET', '/github/repositories/me/nowhere')).status).toBe(404);
    expect((await send('GET', '/github/repositories/-x/app')).status).toBe(400);
    expect(await (await send('GET', `/environments/${id}/branches`)).json()).toEqual(['feat/one']);
  });

  it('says what would be lost with a thread, whose files go with it', async () => {
    // Arrange
    const { id: environmentId } = await environmentFrom(await send('POST', '/environments', { name: 'Shop', repositories: ['me/app'] }));
    await setUpEnds(environmentId, 'ready');
    const { id: threadId } = threadSchema.parse(await (await send('POST', '/threads')).json());
    const unsaved = async () => (await send('GET', `/threads/${threadId}/unsaved-work`)).json();
    expect(await unsaved()).toEqual({ changedFiles: 0, unpushedCommits: 0 });
    const client = await TestClient.connect(server.wsUrl);
    client.send({ type: 'send', threadId, content: 'hi', environmentId, branch: 'feat/one' });
    await vi.waitFor(() => {
      expect(server.agents).toHaveLength(1);
    });
    server.places.unsaved = { changedFiles: 2, unpushedCommits: 1 };

    // Act and assert
    expect(await (await send('GET', `/threads/${threadId}`)).json()).toMatchObject({ branch: 'feat/one' });
    expect(await unsaved()).toEqual({ changedFiles: 2, unpushedCommits: 1 });
    expect((await send('DELETE', `/threads/${threadId}`)).status).toBe(204);
    await vi.waitFor(() => {
      expect(server.places.removed).toContain(server.agents[0]?.place.cwd);
    });
  });

  it('puts a thread beside another, whose files then are not lost with either', async () => {
    // Arrange
    const { id: environmentId } = await environmentFrom(await send('POST', '/environments', { name: 'Shop', repositories: ['me/app'] }));
    await setUpEnds(environmentId, 'ready');
    const client = await TestClient.connect(server.wsUrl);
    const first = threadSchema.parse(await (await send('POST', '/threads')).json());
    expect((await send('POST', '/threads', { besideThreadId: first.id })).status).toBe(409);
    expect((await send('POST', '/threads', { besideThreadId: crypto.randomUUID() })).status).toBe(404);
    client.send({ type: 'send', threadId: first.id, content: 'hi', environmentId });
    await vi.waitFor(() => {
      expect(server.agents).toHaveLength(1);
    });
    server.places.unsaved = { changedFiles: 2, unpushedCommits: 0 };
    const unsaved = async (id: string) => (await send('GET', `/threads/${id}/unsaved-work`)).json();
    expect(await unsaved(first.id)).toEqual({ changedFiles: 2, unpushedCommits: 0 });

    // Act
    const beside = threadSchema.parse(await (await send('POST', '/threads', { besideThreadId: first.id })).json());

    // Assert
    expect(beside.workingCopyId).not.toBeNull();
    expect(await unsaved(first.id)).toEqual({ changedFiles: 0, unpushedCommits: 0 });
    await send('DELETE', `/threads/${first.id}`);
    expect(await unsaved(beside.id)).toEqual({ changedFiles: 2, unpushedCommits: 0 });
  });
});
