import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { projectSchema, repositorySchema } from '@cortex/protocol';

import { TestClient } from '../utils/test-client.ts';
import { TestRepositories } from '../utils/test-repositories.ts';
import { type TestServer, startTestServer } from '../utils/test-server.ts';

const UNKNOWN_ID = '7d8f7a52-5f0e-4d5e-9a3b-0c5f2d1e8a11';

describe('repository API', () => {
  let server: TestServer;
  let repositories: TestRepositories;
  let route: string;
  beforeEach(async () => {
    repositories = new TestRepositories();
    server = await startTestServer(repositories);
    const project = projectSchema.parse(await (await send('POST', 'projects', { name: 'Webshop' })).json());
    route = `projects/${project.id}/repositories`;
  });
  afterEach(async () => {
    await server.close();
    repositories.remove();
  });

  const send = (method: string, path: string, body?: unknown) =>
    fetch(`${server.baseUrl}/api/${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
  const listed = async () => projectSchema.array().parse(await (await send('GET', 'projects')).json())[0]?.repositories;

  it('clones a repository, refuses to do so again while it does, and lets go of it, and tells every client each time', async () => {
    // Arrange
    repositories.onGithub('acme/api');
    repositories.set('slow', true);
    const client = await TestClient.connect(server.wsUrl);
    const statusIs = (status: string) =>
      vi.waitFor(async () => {
        expect(await listed()).toMatchObject([{ status }]);
      });

    // Act and assert
    const response = await send('POST', route, { from: 'github', name: 'acme/api' });
    expect(response.status).toBe(201);
    const { id, status } = repositorySchema.parse(await response.json());
    expect(status).toBe('cloning');
    expect((await send('POST', `${route}/${id}/retry`)).status).toBe(409);
    repositories.set('slow', false);
    await statusIs('ready');

    expect((await send('DELETE', `${route}/${id}`)).status).toBe(204);
    expect(await listed()).toEqual([]);
    await vi.waitFor(() => {
      expect(client.ofType('projects_changed')).toHaveLength(3);
    });
  });

  it('changes the command that sets worktrees up, and takes a blank one for none', async () => {
    repositories.onGithub('acme/api');
    const body = { from: 'folder', folder: repositories.cloned('acme/api'), setupCommand: ' pnpm install ' };
    const { id, setupCommand } = repositorySchema.parse(await (await send('POST', route, body)).json());
    expect(setupCommand).toBe('pnpm install');

    const response = await send('PATCH', `${route}/${id}`, { setupCommand: ' ' });

    expect(response.status).toBe(200);
    expect(repositorySchema.parse(await response.json()).setupCommand).toBeNull();
    expect((await send('PATCH', `${route}/${id}`, { folder: '/' })).status).toBe(400);
    expect((await send('PATCH', `${route}/${UNKNOWN_ID}`, { setupCommand: '' })).status).toBe(404);
  });

  it('says why a folder cannot be connected', async () => {
    const response = await send('POST', route, { from: 'folder', folder: '/nowhere/api' });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      status: 'error',
      message: 'There is no folder /nowhere/api on the computer Cortex runs on.'
    });
  });

  it.each([
    ['a folder that is not whole', { from: 'folder', folder: 'code/api' }],
    ['a name that git would take for an option', { from: 'github', name: '--upload-pack=x/y' }],
    ['a name that leads elsewhere', { from: 'github', name: 'acme/..' }],
    ['no kind', { folder: '/code/api' }]
  ])('answers 400 to %s', async (_case, body) => {
    const response = await send('POST', route, body);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ status: 'error', message: 'Invalid repository' });
  });

  it.each([
    ['POST', `projects/${UNKNOWN_ID}/repositories`, 404, 'Project not found'],
    ['POST', 'projects/1/repositories', 400, 'Invalid project id'],
    ['POST', `projects/${UNKNOWN_ID}/repositories/${UNKNOWN_ID}/retry`, 404, 'Repository not found'],
    ['POST', `projects/${UNKNOWN_ID}/repositories/1/retry`, 400, 'Invalid repository id'],
    ['DELETE', `projects/${UNKNOWN_ID}/repositories/${UNKNOWN_ID}`, 404, 'Repository not found'],
    ['DELETE', `projects/${UNKNOWN_ID}/repositories/1`, 400, 'Invalid repository id']
  ])('answers %s %s with %i', async (method, path, status, message) => {
    const response = await send(method, path, { from: 'folder', folder: '/code/api' });

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ status: 'error', message });
  });
});
