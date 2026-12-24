import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type Project, projectSchema, threadSchema } from '@cortex/protocol';

import { TestClient } from '../utils/test-client.ts';
import { seedThread } from '../utils/test-db.ts';
import { type TestServer, startTestServer } from '../utils/test-server.ts';

const UNKNOWN_ID = '7d8f7a52-5f0e-4d5e-9a3b-0c5f2d1e8a11';

describe('project API', () => {
  let server: TestServer;
  beforeEach(async () => {
    server = await startTestServer();
  });
  afterEach(() => server.close());

  const send = (method: string, path: string, body?: unknown) =>
    fetch(`${server.baseUrl}/api/${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
  const createProject = async (name: string): Promise<Project> => {
    const response = await send('POST', 'projects', { name });
    return projectSchema.parse(await response.json());
  };
  const listed = async () => (await send('GET', 'projects')).json();

  it('creates, renames and deletes a project, and tells every client each time', async () => {
    // Arrange
    const client = await TestClient.connect(server.wsUrl);
    const toldTimes = (count: number) =>
      vi.waitFor(() => {
        expect(client.ofType('projects_changed')).toHaveLength(count);
      });

    // Act and assert
    const created = await send('POST', 'projects', { name: '  Webshop ' });
    expect(created.status).toBe(201);
    const project = projectSchema.parse(await created.json());
    expect(project.name).toBe('Webshop');
    expect(await listed()).toEqual([project]);
    await toldTimes(1);

    const renamed = await send('PATCH', `projects/${project.id}`, { name: 'Shop' });
    expect(renamed.status).toBe(200);
    expect(await renamed.json()).toMatchObject({ id: project.id, name: 'Shop' });
    await toldTimes(2);

    expect((await send('DELETE', `projects/${project.id}`)).status).toBe(204);
    expect(await listed()).toEqual([]);
    await toldTimes(3);
  });

  it('deletes the threads of a project with it, and their folders, and leaves the others', async () => {
    // Arrange
    const [webshop, finance] = [await createProject('Webshop'), await createProject('Finance')];
    const startIn = async (projectId: string) => {
      const response = await send('POST', 'threads', { projectId });
      expect(response.status).toBe(201);
      return threadSchema.parse(await response.json());
    };
    const [one, two, other] = [await startIn(webshop.id), await startIn(webshop.id), await startIn(finance.id)];
    const outside = seedThread(server.daos);
    expect(one.projectId).toBe(webshop.id);

    // Act
    const response = await send('DELETE', `projects/${webshop.id}`);

    // Assert
    expect(response.status).toBe(204);
    const left = threadSchema.array().parse(await (await send('GET', 'threads')).json());
    expect(new Map(left.map(({ id, projectId }) => [id, projectId]))).toEqual(
      new Map([
        [other.id, finance.id],
        [outside.id, null]
      ])
    );
    expect(server.removedFolders.toSorted()).toEqual([`/workspace/${one.id}`, `/workspace/${two.id}`].toSorted());
  });

  it('refuses a thread in a project that is gone', async () => {
    const response = await send('POST', 'threads', { projectId: UNKNOWN_ID });

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ status: 'error', message: expect.stringContaining('This project is gone') as string });
    expect(await (await send('GET', 'threads')).json()).toEqual([]);
  });

  it('answers 409 to a name another project has', async () => {
    await createProject('Webshop');

    const response = await send('POST', 'projects', { name: 'webshop' });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ status: 'error', message: 'There is already a project named Webshop' });
  });

  it.each([
    ['PATCH', UNKNOWN_ID, 404, 'Project not found'],
    ['PATCH', '1', 400, 'Invalid project id'],
    ['DELETE', UNKNOWN_ID, 404, 'Project not found'],
    ['DELETE', '1', 400, 'Invalid project id']
  ])('answers %s of project %s with %i in the standard error body', async (method, id, status, message) => {
    const response = await send(method, `projects/${id}`, method === 'PATCH' ? { name: 'Shop' } : undefined);

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ status: 'error', message });
  });

  it.each([
    ['a blank name', { name: ' ' }],
    ['a name over 50 characters', { name: 'x'.repeat(51) }],
    ['no name', {}],
    ['an unknown field', { name: 'Shop', color: 'red' }]
  ])('answers 400 to creating or renaming a project with %s', async (_case, body) => {
    const project = await createProject('Webshop');

    const responses = [await send('POST', 'projects', body), await send('PATCH', `projects/${project.id}`, body)];

    for (const response of responses) {
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ status: 'error', message: 'Invalid project' });
    }
    expect(await listed()).toEqual([project]);
  });
});
