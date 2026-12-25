import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TestClient } from '../utils/test-client.ts';
import { TestRepositories, git } from '../utils/test-repositories.ts';
import { type TestServer, startTestServer } from '../utils/test-server.ts';

describe('git-tools API', () => {
  let server: TestServer;
  let repositories: TestRepositories;
  beforeEach(async () => {
    repositories = new TestRepositories();
    server = await startTestServer(repositories);
  });
  afterEach(async () => {
    await server.close();
    repositories.remove();
  });

  /** A thread on a turn, in a project with the repository `api`, and what sends a message as its session does. */
  async function startSession() {
    const { services, agents, baseUrl } = server;
    const project = services.projectService.create({ name: 'Webshop' });
    repositories.onGithub('acme/api');
    const root = repositories.clonedFromGithub('acme/api');
    await services.repositoryService.connect(project.id, { from: 'folder', folder: root, setupCommand: '' });
    const { id: threadId } = services.threads.create({ projectId: project.id });
    const client = await TestClient.connect(server.wsUrl);
    client.send({ type: 'subscribe', threadId });
    await vi.waitFor(() => {
      expect(client.ofType('subscribed')).toHaveLength(1);
    });
    services.threads.send(threadId, { content: 'hi', commandId: crypto.randomUUID() });
    await vi.waitFor(() => {
      expect(agents.at(-1)?.sent).toEqual(['hi']);
    });
    const access = agents.at(-1)?.mcp;
    const url = `${baseUrl}${access?.servers.find(({ name }) => name === 'cortex_git')?.url ?? ''}`;
    const send = (message: object, init: RequestInit = {}) =>
      fetch(url, {
        method: 'POST',
        body: JSON.stringify({ jsonrpc: '2.0', ...message }),
        headers: { 'content-type': 'application/json', authorization: `Bearer ${access?.pass ?? ''}` },
        ...init
      });
    const commit = async (args: object): Promise<unknown> => {
      const response = await send({ id: 1, method: 'tools/call', params: { name: 'commit', arguments: args } });
      return response.json();
    };
    const folder = /worktree (\S+)\nHEAD \S+\nbranch refs\/heads\/cortex/.exec(git(root, 'worktree', 'list', '--porcelain'))?.[1] ?? '';
    return { threadId, client, root, folder, send, commit, branch: `cortex/${threadId.slice(0, 8)}` };
  }

  it('says what it is and which tool it has', async () => {
    const { send } = await startSession();

    const begun = await send({ id: 'a', method: 'initialize', params: { protocolVersion: '2025-06-18' } });
    const newer = await send({ id: 2, method: 'initialize', params: { protocolVersion: '2099-01-01' } });
    const told = await send({ method: 'notifications/initialized' });
    const listed = await send({ id: 3, method: 'tools/list' });

    expect(await begun.json()).toMatchObject({
      jsonrpc: '2.0',
      id: 'a',
      result: { protocolVersion: '2025-06-18', capabilities: { tools: {} } }
    });
    expect(await newer.json()).toMatchObject({ result: { protocolVersion: '2025-11-25' } });
    expect(told.status).toBe(202);
    expect(await listed.json()).toMatchObject({
      id: 3,
      result: {
        tools: [
          { name: 'commit', inputSchema: { type: 'object', required: ['repository', 'message'] } },
          { name: 'propose_pull_request', inputSchema: { type: 'object', required: ['repository', 'title', 'body'] } },
          { name: 'pull_requests', inputSchema: { type: 'object' } }
        ]
      }
    });
  });

  it('commits what the thread changed, which the thread then shows', async () => {
    const { threadId, root, folder, branch, commit } = await startSession();
    writeFileSync(path.join(folder, 'README.md'), 'changed');

    const answer = await commit({ repository: 'api', message: 'Change the readme' });

    const id = git(root, 'rev-parse', branch);
    expect(answer).toEqual({
      jsonrpc: '2.0',
      id: 1,
      result: {
        content: [{ type: 'text', text: `Committed 1 file in api as ${id.slice(0, 10)}. This commit is not pushed.` }],
        isError: false
      }
    });
    const response = await fetch(`${server.baseUrl}/api/threads/${threadId}/diff`);
    expect(await response.json()).toMatchObject([{ name: 'api', commits: [{ id, subject: 'Change the readme' }], uncommittedCount: 0 }]);
  });

  it.each([
    [
      'a repository the thread has not',
      { repository: '../api', message: 'x' },
      'Not done: There is no repository ../api in this thread. It has: api'
    ],
    ['a repository without changes', { repository: 'api', message: 'x' }, 'Not done: Nothing is changed in it'],
    ['an empty message', { repository: 'api', message: ' ' }, 'message'],
    ['something it does not know', { repository: 'api', message: 'x', push: true }, 'push']
  ])('tells the agent why it does not commit %s', async (_what, args, text) => {
    const { root, branch, commit } = await startSession();
    const before = git(root, 'rev-parse', branch);

    const answer = await commit(args);

    expect(answer).toMatchObject({ result: { isError: true } });
    expect(JSON.stringify(answer)).toContain(text);
    expect(git(root, 'rev-parse', branch)).toBe(before);
  });

  it('proposes a pull request, which it says is not open yet', async () => {
    const { folder, send, commit } = await startSession();
    writeFileSync(path.join(folder, 'README.md'), 'changed');
    await commit({ repository: 'api', message: 'Change the readme' });

    const answer = await send({
      id: 1,
      method: 'tools/call',
      params: { name: 'propose_pull_request', arguments: { repository: 'api', title: 'Change the readme', body: '' } }
    });

    const text =
      'Proposed for main of acme/api. The proposal pushes and opens nothing: the user does that with the button for pull requests at the top of the thread.';
    expect(await answer.json()).toMatchObject({ result: { isError: false, content: [{ text }] } });
  });

  it('says what the user pushed and merged since, of which the agent was not told', async () => {
    const { threadId, folder, root, branch, send, commit } = await startSession();
    const look = async (): Promise<unknown> => {
      const response = await send({ id: 1, method: 'tools/call', params: { name: 'pull_requests', arguments: {} } });
      return response.json();
    };
    writeFileSync(path.join(folder, 'README.md'), 'changed');
    await commit({ repository: 'api', message: 'Change the readme' });
    expect(JSON.stringify(await look())).toContain('none of its commits are pushed');

    const { pullRequestService } = server.services;
    await pullRequestService.push(threadId, { repository: 'api', pullRequestId: null, commit: git(root, 'rev-parse', branch) });
    repositories.setPullRequest(7, { state: 'closed', merged_at: '2026-01-01T00:00:00Z' });

    const text = 'api: #7 "Change the readme" is merged: https://github.com/acme/api/pull/7\nAll that is committed in api is pushed.';
    expect(await look()).toMatchObject({ result: { isError: false, content: [{ text }] } });
  });

  it('answers nobody without the pass of a session that is there', async () => {
    const { threadId, send } = await startSession();
    const message = { id: 1, method: 'tools/list' };
    const without = await send(message, { headers: { 'content-type': 'application/json' } });

    server.services.threads.delete(threadId);

    expect(without.status).toBe(403);
    await vi.waitFor(async () => {
      const response = await send(message);
      expect(response.status).toBe(403);
    });
  });

  it('refuses what is no message, a method it has not, and to be listened to', async () => {
    const { send } = await startSession();

    const [unread, unknown, listening] = [
      await send({ id: null }),
      await send({ id: 1, method: 'prompts/list' }),
      await send({}, { method: 'GET', body: null })
    ];

    expect(unread.status).toBe(400);
    expect(await unknown.json()).toEqual({ jsonrpc: '2.0', id: 1, error: { code: -32601, message: 'There is no prompts/list here' } });
    expect(listening.status).toBe(405);
  });
});
