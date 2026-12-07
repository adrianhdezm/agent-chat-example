import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { taskSchema } from '@agent-chat/shared';

import { type TestServer, startTestServer } from '../utils/test-server.ts';

const UNKNOWN_ID = '7d8f7a52-5f0e-4d5e-9a3b-0c5f2d1e8a11';

describe('task API', () => {
  let server: TestServer;
  beforeEach(async () => {
    server = await startTestServer();
  });
  afterEach(() => server.close());

  it('creates a task without a body, then lists, reads and deletes it', async () => {
    const created = await fetch(`${server.baseUrl}/api/tasks`, { method: 'POST' });
    expect(created.status).toBe(201);
    const task = taskSchema.parse(await created.json());
    expect(task.title).toBe('New Task');

    expect(await (await fetch(`${server.baseUrl}/api/tasks`)).json()).toEqual([task]);
    expect(await (await fetch(`${server.baseUrl}/api/tasks/${task.id}`)).json()).toEqual(task);
    expect(await (await fetch(`${server.baseUrl}/api/tasks/${task.id}/messages`)).json()).toEqual([]);

    expect((await fetch(`${server.baseUrl}/api/tasks/${task.id}`, { method: 'DELETE' })).status).toBe(204);
    expect(await (await fetch(`${server.baseUrl}/api/tasks`)).json()).toEqual([]);
  });

  it.each([
    ['GET', `/api/tasks/${UNKNOWN_ID}`, 404, 'Task not found'],
    ['GET', `/api/tasks/${UNKNOWN_ID}/messages`, 404, 'Task not found'],
    ['DELETE', `/api/tasks/${UNKNOWN_ID}`, 404, 'Task not found'],
    ['GET', '/api/tasks/1', 400, 'Invalid task id'],
    ['GET', '/api/nothing', 404, 'Not Found: GET /api/nothing']
  ])('answers %s %s with %i in the standard error body', async (method, path, status, message) => {
    const response = await fetch(`${server.baseUrl}${path}`, { method });

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ status: 'error', message });
  });

  it.each([
    ['an unknown field', '{"name":"x"}'],
    ['malformed JSON', '{']
  ])('answers 400 to a task with %s', async (_case, body) => {
    const response = await fetch(`${server.baseUrl}/api/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ status: 'error' });
  });

  it('refuses a page from another site', async () => {
    const response = await fetch(`${server.baseUrl}/api/tasks`, { method: 'POST', headers: { Origin: 'https://evil.example' } });

    expect(response.status).toBe(403);
    expect(server.store.listTasks()).toEqual([]);
  });
});
