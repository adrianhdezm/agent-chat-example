import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environmentSchema, threadSchema } from '@cortex/protocol';

import { DEFAULT_ENVIRONMENT_ID } from '../../src/db/schemas/environment.schema.ts';
import { TestClient } from '../utils/test-client.ts';
import { type TestServer, startTestServer } from '../utils/test-server.ts';

describe('environment API', () => {
  let server: TestServer;
  beforeEach(async () => {
    server = await startTestServer();
  });
  afterEach(() => server.close());

  const send = (method: string, path: string, body: unknown) =>
    fetch(`${server.baseUrl}/api/environments${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
  const create = (body: unknown) => send('POST', '', body);
  const created = async (body: unknown) => environmentSchema.parse(await (await create(body)).json());
  const threadOf = async (id: string) => threadSchema.parse(await (await fetch(`${server.baseUrl}/api/threads/${id}`)).json());
  const newThread = async () => threadSchema.parse(await (await fetch(`${server.baseUrl}/api/threads`, { method: 'POST' })).json());

  it('creates an environment with a folder made from its name, lists it after the default one, and tells every client', async () => {
    const client = await TestClient.connect(server.wsUrl);

    const response201 = await create({ name: ' Node 24: Café ' });

    expect(response201.status).toBe(201);
    expect(environmentSchema.parse(await response201.json())).toMatchObject({
      name: 'Node 24: Café',
      folder: 'node-24-cafe',
      isBuiltIn: false
    });
    const response = await fetch(`${server.baseUrl}/api/environments`);
    const listed = environmentSchema.array().parse(await response.json());
    expect(listed.map(({ name }) => name)).toEqual(['Default', 'Node 24: Café']);
    await vi.waitFor(() => {
      expect(client.ofType('environments_changed')).toHaveLength(1);
    });
  });

  it.each([
    [400, 'no name', { name: ' ' }, 'Invalid environment'],
    [400, 'a field there is not', { name: 'App', path: '/etc' }, 'Invalid environment'],
    [400, 'a website that is every one', { name: 'App', allowedWebsites: ['*'] }, 'Invalid environment'],
    [400, 'a website that is this machine', { name: 'App', allowedWebsites: ['localhost'] }, 'Invalid environment'],
    [409, 'a name that is taken, in any case', { name: 'DEFAULT' }, 'There is already an environment named Default'],
    [409, 'a name whose folder is taken', { name: 'Default!' }, 'There is already a folder default in the workspace'],
    [409, 'a name no folder can be made from', { name: '../..' }, 'The name needs a letter from a to z or a digit, for the folder']
  ])('answers %i to %s', async (status, _case, body, message) => {
    const response = await create(body);

    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ message });
  });

  it('gives a thread a folder of its own in the environment its first message chose, and keeps it there until it is deleted', async () => {
    // Arrange
    const { id: environmentId } = await created({ name: 'App' });
    const client = await TestClient.connect(server.wsUrl);
    const thread = await newThread();
    expect(thread.environment).toEqual({ id: DEFAULT_ENVIRONMENT_ID, name: 'Default' });

    // Act
    client.send({ type: 'send', threadId: thread.id, content: 'hi', environmentId });
    await vi.waitFor(() => {
      expect(server.agents).toHaveLength(1);
    });
    client.send({ type: 'send', threadId: thread.id, content: 'more', environmentId: DEFAULT_ENVIRONMENT_ID });

    // Assert
    await vi.waitFor(() => {
      expect(client.ofType('command_rejected')).toMatchObject([
        { reason: 'This thread is in App, which cannot change once something has been said in it.' }
      ]);
    });
    expect((await threadOf(thread.id)).environment).toEqual({ id: environmentId, name: 'App' });
    const other = await newThread();
    client.send({ type: 'send', threadId: other.id, content: 'hi', environmentId });
    await vi.waitFor(() => {
      expect(server.agents).toHaveLength(2);
    });
    const [one, two] = server.agents.map(({ place }) => place.cwd);
    expect(one).toMatch(/^\/workspace\/app\/copies\/[0-9a-f-]{36}$/);
    expect(two).toMatch(/^\/workspace\/app\/copies\/[0-9a-f-]{36}$/);
    expect(one).not.toBe(two);
    server.places.otherFiles.count = 3;
    const unsaved = await fetch(`${server.baseUrl}/api/threads/${thread.id}/unsaved-work`);
    expect(await unsaved.json()).toEqual({ otherFiles: 3, changedFiles: 0, unpushedCommits: 0 });
    await fetch(`${server.baseUrl}/api/threads/${thread.id}`, { method: 'DELETE' });
    expect(server.places.removed).toEqual([one]);
  });

  it('changes what it is given, and has the threads in it go by a new name', async () => {
    // Arrange
    const variables = [{ name: 'JIRA_PROJECT', value: 'ABC', description: 'Where our tickets are' }];
    const { id } = await created({ name: 'App' });
    const client = await TestClient.connect(server.wsUrl);
    const thread = await newThread();
    client.send({ type: 'send', threadId: thread.id, content: 'hi', environmentId: id });
    await vi.waitFor(() => {
      expect(server.agents).toHaveLength(1);
    });

    // Act
    const changed = await send('PATCH', `/${id}`, { name: 'Shop', description: 'The shop.', variables });

    // Assert
    expect(changed.status).toBe(200);
    expect(await changed.json()).toMatchObject({ name: 'Shop', folder: 'app', description: 'The shop.', variables });
    expect((await threadOf(thread.id)).environment?.name).toBe('Shop');
  });

  it('keeps new threads out of an archived environment, until it is brought back', async () => {
    // Arrange
    const { id } = await created({ name: 'App' });
    const client = await TestClient.connect(server.wsUrl);
    const thread = await newThread();

    // Act and assert
    expect(await (await send('PATCH', `/${id}`, { isArchived: true })).json()).toMatchObject({ isArchived: true });
    client.send({ type: 'send', threadId: thread.id, content: 'hi', environmentId: id });
    await vi.waitFor(() => {
      expect(client.ofType('command_rejected')).toMatchObject([{ reason: 'App is archived. Pick another environment.' }]);
    });
    expect(await (await send('PATCH', `/${id}`, { isArchived: false })).json()).toMatchObject({ isArchived: false });
    client.send({ type: 'send', threadId: thread.id, content: 'hi', environmentId: id });
    await vi.waitFor(() => {
      expect(server.agents).toHaveLength(1);
    });
  });

  it.each([
    ['renamed', { name: 'Home' }],
    ['archived', { isArchived: true }]
  ])('does not let the default environment be %s, and lets the rest of it change', async (_case, changes) => {
    const refused = await send('PATCH', `/${DEFAULT_ENVIRONMENT_ID}`, changes);

    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ message: 'Default is built in, and cannot be renamed, archived or given repositories' });
    expect((await send('PATCH', `/${DEFAULT_ENVIRONMENT_ID}`, { name: 'Default', description: 'For odd jobs.' })).status).toBe(200);
  });

  it('answers 409 to a name that is taken, 404 to an environment there is not, and 400 to what is none', async () => {
    const { id } = await created({ name: 'App' });

    expect((await send('PATCH', `/${id}`, { name: 'default' })).status).toBe(409);
    expect((await send('PATCH', `/${id}`, { name: 'APP' })).status).toBe(200);
    expect((await send('PATCH', '/7d8f7a52-5f0e-4d5e-9a3b-0c5f2d1e8a11', { name: 'Other' })).status).toBe(404);
    expect((await send('PATCH', '/nobody', { name: 'Other' })).status).toBe(400);
    expect((await send('PATCH', `/${id}`, { variables: [{ name: 'PATH', value: '/tmp', description: '' }] })).status).toBe(400);
  });
});
