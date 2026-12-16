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

  const create = (body: unknown) =>
    fetch(`${server.baseUrl}/api/environments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });

  it('creates an environment with a folder made from its name, lists it after the default one, and tells every client', async () => {
    const client = await TestClient.connect(server.wsUrl);

    const created = await create({ name: ' Node 24: Café ' });

    expect(created.status).toBe(201);
    expect(environmentSchema.parse(await created.json())).toMatchObject({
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
    [409, 'a name that is taken, in any case', { name: 'DEFAULT' }, 'There is already an environment named Default'],
    [409, 'a name whose folder is taken', { name: 'Default!' }, 'There is already a folder default in the workspace'],
    [409, 'a name no folder can be made from', { name: '../..' }, 'The name needs a letter from a to z or a digit, for the folder']
  ])('answers %i to %s', async (status, _case, body, message) => {
    const response = await create(body);

    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ message });
  });

  it('starts a thread’s agent in the folder of the environment its first message chose, and keeps it there', async () => {
    // Arrange
    const { id: environmentId } = environmentSchema.parse(await (await create({ name: 'App' })).json());
    const client = await TestClient.connect(server.wsUrl);
    const created = await fetch(`${server.baseUrl}/api/threads`, { method: 'POST' });
    const thread = threadSchema.parse(await created.json());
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
    expect(server.agents[0]?.cwd).toBe('/workspace/app/shared');
    const response = await fetch(`${server.baseUrl}/api/threads/${thread.id}`);
    expect(await response.json()).toMatchObject({ environment: { id: environmentId, name: 'App' } });
  });
});
