import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type ThreadPullRequests, threadPullRequestsSchema } from '@cortex/protocol';

import { TestRepositories, git } from '../utils/test-repositories.ts';
import { type TestServer, startTestServer } from '../utils/test-server.ts';

const proposal = { repository: 'api', title: 'Change the readme', body: 'As it was **wrong**.' };

describe('thread-repository API', () => {
  let server: TestServer;
  let repositories: TestRepositories;
  let remote: string;
  let threadId: string;
  let branch: string;
  beforeEach(async () => {
    repositories = new TestRepositories();
    server = await startTestServer(repositories);
    remote = repositories.onGithub('acme/api');
  });
  afterEach(async () => {
    await server.close();
    repositories.remove();
  });

  /** A thread of a project with the repository, whose agent has begun. */
  async function startThread(folder: string): Promise<void> {
    const { services, agents } = server;
    const project = services.projectService.create({ name: 'Webshop' });
    await services.repositoryService.connect(project.id, { from: 'folder', folder, setupCommand: '' });
    ({ id: threadId } = services.threads.create({ projectId: project.id }));
    branch = `cortex/${threadId.slice(0, 8)}`;
    services.open(threadId).subscribe(() => undefined);
    services.threads.send(threadId, { content: 'hi', commandId: crypto.randomUUID() });
    await vi.waitFor(() => {
      expect(agents.at(-1)?.sent).toEqual(['hi']);
    });
  }
  const commit = async (content: string): Promise<string> => {
    const { worktreeService } = server.services;
    writeFileSync(path.join(worktreeService.get(threadId, 'api').folder, 'README.md'), content);
    const { id } = await worktreeService.commit(threadId, { repository: 'api', message: content });
    return id;
  };
  const propose = (changes: Partial<typeof proposal> = {}) =>
    server.services.pullRequestService.propose(threadId, { ...proposal, ...changes });
  const shown = async (): Promise<ThreadPullRequests> => {
    const response = await fetch(`${server.baseUrl}/api/threads/${threadId}/pull-requests`);
    return threadPullRequestsSchema.parse(await response.json());
  };
  const seventh = {
    repository: 'api',
    githubName: 'acme/api',
    number: 7,
    title: 'Change the readme',
    url: 'https://github.com/acme/api/pull/7',
    state: 'ready'
  };
  /** Clicks: `last` is the commit that was shown, and `pullRequestId` what it was for. */
  const push = (pullRequestId: string | null, last: string, repository = 'api') =>
    fetch(`${server.baseUrl}/api/threads/${threadId}/pull-requests`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ repository, pullRequestId, commit: last })
    });
  const pushed = () =>
    git(remote, 'for-each-ref', '--format=%(refname:short) %(objectname)')
      .split('\n')
      .filter((ref) => !ref.startsWith('main'));

  it('shows what an agent proposes, and pushes and opens nothing before the user does', async () => {
    await startThread(repositories.clonedFromGithub('acme/api'));
    const last = await commit('one');

    const { id } = await propose();

    expect(await shown()).toEqual({
      opened: [],
      pushes: [
        {
          repository: 'api',
          githubName: 'acme/api',
          pullRequestId: id,
          number: null,
          title: 'Change the readme',
          commit: last,
          commitCount: 1
        }
      ],
      error: null
    });
    expect(pushed()).toEqual([]);
    expect(existsSync(path.join(repositories.root, 'asked.json'))).toBe(false);
  });

  it('pushes the branch and opens it with a click, once, and pushes what is committed later with another', async () => {
    // Arrange
    await startThread(repositories.clonedFromGithub('acme/api'));
    const first = await commit('one');
    const { id } = await propose();

    // Act
    const [one, again] = await Promise.all([push(id, first), push(id, first)]);

    // Assert
    expect([one.status, again.status]).toEqual([204, 204]);
    expect(pushed()).toEqual([`${branch} ${first}`]);
    expect(JSON.parse(readFileSync(path.join(repositories.root, 'asked.json'), 'utf8'))).toEqual({
      title: 'Change the readme',
      body: 'As it was **wrong**.',
      base: 'main',
      head: branch
    });
    expect(await shown()).toEqual({ opened: [seventh], pushes: [], error: null });

    // A later commit waits for its own click, and is no new pull request.
    const second = await commit('two');
    expect(await shown()).toMatchObject({ opened: [seventh], pushes: [{ pullRequestId: id, number: 7, commit: second, commitCount: 1 }] });
    expect(pushed()).toEqual([`${branch} ${first}`]);
    await expect(propose()).rejects.toThrow('Pull request #7 of it is open already');
    rmSync(path.join(repositories.root, 'asked.json'));
    const later = await push(id, second);
    expect(later.status).toBe(204);
    expect(pushed()).toEqual([`${branch} ${second}`]);
    expect(existsSync(path.join(repositories.root, 'asked.json'))).toBe(false);
  });

  it('pushes nothing the user was not shown: neither a later commit nor another proposal', async () => {
    await startThread(repositories.clonedFromGithub('acme/api'));
    const first = await commit('one');
    const before = await propose();
    const second = await commit('two');

    const stale = await push(before.id, first);
    await propose({ title: 'Another' });
    const replaced = await push(before.id, second);

    expect([stale.status, replaced.status]).toEqual([409, 409]);
    expect(await stale.json()).toMatchObject({ message: 'The pull request has changed by now. Look at it, then try again.' });
    expect(await replaced.json()).toMatchObject({ message: 'The pull request has changed by now. Look at it, then try again.' });
    expect(pushed()).toEqual([]);
  });

  it('needs no proposal: it is then of what the commits say', async () => {
    // Arrange
    await startThread(repositories.clonedFromGithub('acme/api'));
    expect(await shown()).toEqual({ opened: [], pushes: [], error: null });
    await commit('one');
    const last = await commit('two');
    expect(await shown()).toMatchObject({ opened: [], pushes: [{ pullRequestId: null, number: null, title: 'one', commitCount: 2 }] });

    // Act
    const response = await push(null, last);

    // Assert
    expect(response.status).toBe(204);
    expect(pushed()).toEqual([`${branch} ${last}`]);
    const asked: unknown = JSON.parse(readFileSync(path.join(repositories.root, 'asked.json'), 'utf8'));
    expect(asked).toEqual({ title: 'one', body: '- one\n- two', base: 'main', head: branch });
    expect(await shown()).toEqual({ opened: [{ ...seventh, title: 'one' }], pushes: [], error: null });
  });

  it('does not take the text of the commits once the agent proposed another', async () => {
    await startThread(repositories.clonedFromGithub('acme/api'));
    const last = await commit('one');
    await propose();

    const response = await push(null, last);

    expect(response.status).toBe(409);
    expect(pushed()).toEqual([]);
  });

  it('says how far each is on GitHub by now, and makes another one of what is committed after a merge', async () => {
    // Arrange
    await startThread(repositories.clonedFromGithub('acme/api'));
    await push(null, await commit('one'));
    const states = async () => (await shown()).opened.map(({ number, title, state }) => `#${String(number)} ${title}: ${state}`);

    // Act and assert
    repositories.setPullRequest(7, { draft: true });
    expect(await states()).toEqual(['#7 one: draft']);
    repositories.setPullRequest(7, { state: 'closed', merged_at: '2026-01-01T00:00:00Z' });
    expect(await states()).toEqual(['#7 one: merged']);
    await expect(propose()).rejects.toThrow('Nothing new is committed in api');

    // Only of what is new.
    const last = await commit('two');
    expect((await shown()).pushes).toMatchObject([{ pullRequestId: null, number: null, title: 'two', commitCount: 1 }]);
    const { id } = await propose();
    const next = await push(id, last);
    expect(next.status).toBe(204);
    expect(await states()).toEqual(['#8 Change the readme: ready', '#7 one: merged']);
  });

  it('has the commits of one that was closed without a merge go in another', async () => {
    await startThread(repositories.clonedFromGithub('acme/api'));
    const last = await commit('one');
    await push(null, last);

    repositories.setPullRequest(7, { state: 'closed' });

    expect(await shown()).toMatchObject({ opened: [{ number: 7, state: 'closed' }], pushes: [{ pullRequestId: null, commit: last }] });
  });

  it('lists them as they were last, with the reason, when GitHub cannot be asked', async () => {
    await startThread(repositories.clonedFromGithub('acme/api'));
    await push(null, await commit('one'));

    repositories.set('logged-out', true);

    const { opened, error } = await shown();
    expect(opened).toMatchObject([{ number: 7, state: 'ready' }]);
    expect(error).toContain('gh auth login');
  });

  it('says why GitHub or the remote refuses, and can be tried again', async () => {
    await startThread(repositories.clonedFromGithub('acme/api'));
    const last = await commit('one');
    const { id } = await propose();
    const refusal = path.join(repositories.root, 'refusal.json');
    writeFileSync(refusal, JSON.stringify({ message: 'Validation Failed', errors: [{ message: 'No commits between main and it' }] }));

    const refused = await push(id, last);
    rmSync(refusal);
    const opened = await push(id, last);

    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ message: 'GitHub refused: No commits between main and it' });
    expect(opened.status).toBe(204);

    // Someone else pushed to the branch: that is not overwritten.
    git(remote, 'update-ref', `refs/heads/${branch}`, git(path.join(repositories.root, 'work/acme/api'), 'rev-parse', 'HEAD'));
    repositories.push('acme/api', 'x.txt', 'x');
    git(remote, 'update-ref', `refs/heads/${branch}`, 'refs/heads/main');
    const next = await commit('two');
    const rejected = await push(id, next);
    expect(rejected.status).toBe(409);
    expect(git(remote, 'rev-parse', branch)).toBe(git(remote, 'rev-parse', 'main'));

    // Merged or closed on GitHub.
    repositories.setPullRequest(7, { state: 'closed' });
    const closed = await push(id, next);
    expect(await closed.json()).toMatchObject({ message: 'Pull request #7 is no longer open. What is committed since needs another one.' });
  });

  it('is refused to the agent when it could not be opened: without a commit, a repository on GitHub, or the right to push', async () => {
    await startThread(repositories.clonedFromGithub('acme/api'));
    await expect(propose()).rejects.toThrow('Nothing new is committed in api');
    await expect(propose({ repository: 'web' })).rejects.toThrow('There is no repository web in this thread');
    await commit('one');
    writeFileSync(path.join(remote, 'view.json'), JSON.stringify({ nameWithOwner: 'acme/api', viewerPermission: 'READ' }));
    await expect(propose()).rejects.toThrow('may not push to acme/api');
    git(path.join(repositories.root, 'code/api'), 'remote', 'set-url', 'origin', remote);
    await expect(propose()).rejects.toThrow('api is not from GitHub');
    expect(await shown()).toEqual({ opened: [], pushes: [], error: null });
  });

  it.each([
    ['a commit that is none', () => push(null, '--force'), 400],
    ['a repository the thread has not', () => push(null, 'a'.repeat(40)), 409],
    ['a thread that is not there', () => fetch(`${server.baseUrl}/api/threads/${threadId}/pull-requests`), 404]
  ])('refuses %s', async (_what, ask, status) => {
    threadId = crypto.randomUUID();
    const response = await ask();
    expect(response.status).toBe(status);
  });
});
