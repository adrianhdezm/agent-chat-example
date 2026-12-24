import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Project, ServerEvent } from '@cortex/protocol';

import { WorkspaceService } from '../../../src/thread/workspace.service.ts';
import { fakeHarnesses, sessionResumable, turnEnded } from '../../utils/fake-harness.ts';
import { type TestDb, createTestDb } from '../../utils/test-db.ts';
import { TestRepositories, git } from '../../utils/test-repositories.ts';
import { startThreadServices } from '../../utils/thread-services.ts';

describe('thread.service: the repositories of a thread', () => {
  let daos: TestDb;
  let repositories: TestRepositories;
  let services: ReturnType<typeof startThreadServices>;
  let project: Project;
  let agents: ReturnType<typeof fakeHarnesses>['agents'];
  const start = () => {
    const { harnesses, agents: started } = fakeHarnesses();
    agents = started;
    const workspaceService = new WorkspaceService(repositories.agentFolders[0] ?? '');
    return startThreadServices(daos, { harnessService: harnesses, workspaceService, repositories });
  };
  beforeEach(() => {
    daos = createTestDb();
    repositories = new TestRepositories();
    services = start();
    project = services.projectService.create({ name: 'Webshop' });
  });
  afterEach(async () => {
    await services.close();
    daos.close();
    repositories.remove();
  });

  /** A repository of the project, by the folder it is in. */
  const connect = async (name: string): Promise<string> => {
    repositories.onGithub(name);
    const folder = repositories.cloned(name);
    await services.repositoryService.connect(project.id, { from: 'folder', folder });
    return folder;
  };
  /** A new thread of the project, with what a client that follows it is told. */
  const follow = () => {
    const thread = services.threads.create({ projectId: project.id });
    const live = services.open(thread.id);
    const events: ServerEvent[] = [];
    live.subscribe((event) => events.push(event));
    const isTold = (event: Partial<ServerEvent>) =>
      vi.waitFor(() => {
        expect(events).toContainEqual(expect.objectContaining(event));
      });
    return { live, id: thread.id, folder: path.join(repositories.agentFolders[0] ?? '', thread.id), events, isTold };
  };
  const agentStarts = (count = 1) =>
    vi.waitFor(() => {
      expect(agents).toHaveLength(count);
      expect(agents.at(-1)?.sent).not.toEqual([]);
    });
  const worktreesOf = (repository: string) =>
    git(repository, 'worktree', 'list', '--porcelain')
      .split('\n')
      .filter((line) => line.startsWith('worktree '))
      .toSorted();
  const branchesOf = (repository: string) => git(repository, 'branch', '--format=%(refname:short)').split('\n');

  it('are each at the latest of the remote before its agent starts, which is told of them', async () => {
    // Arrange
    const [api, web] = [await connect('acme/api'), await connect('acme/web')];
    writeFileSync(path.join(api, 'draft.txt'), 'not committed');
    repositories.push('acme/api', 'new.txt', 'pushed since');
    const thread = follow();

    // Act
    thread.live.send('Hi');
    await agentStarts();

    // Assert
    expect(readFileSync(path.join(thread.folder, 'api/new.txt'), 'utf8')).toBe('pushed since');
    expect(existsSync(path.join(thread.folder, 'api/draft.txt'))).toBe(false);
    expect(existsSync(path.join(thread.folder, 'web/README.md'))).toBe(true);
    expect(git(path.join(thread.folder, 'web'), 'branch', '--show-current')).toBe(`cortex/${thread.id.slice(0, 8)}`);
    expect(agents[0]).toMatchObject({ cwd: thread.folder, sent: ['Hi'] });
    expect(agents[0]?.profile.instructions).toContain('- api/\n- web/');
    expect(thread.events.map(({ type }) => type)).toEqual(['subscribed', 'message_added', 'turn_started', 'agent_trouble', 'turn_started']);
    expect(thread.events).toContainEqual(expect.objectContaining({ message: 'Getting the latest api and web…' }));
    // The user's own are as they were, but for the branch of the thread.
    expect(git(api, 'status', '--porcelain')).toBe('?? draft.txt');
    expect(existsSync(path.join(api, 'new.txt'))).toBe(false);
    expect(branchesOf(web)).toEqual([`cortex/${thread.id.slice(0, 8)}`, 'main']);
  });

  it('are taken out of the user’s repositories with the thread, and nothing else is', async () => {
    // Arrange
    const api = await connect('acme/api');
    const [one, other] = [follow(), follow()];
    one.live.send('Hi');
    other.live.send('Hi');
    await agentStarts(2);
    expect(worktreesOf(api)).toHaveLength(3);
    // A worktree of the user's own on a disk that is not there now.
    const own = path.join(repositories.root, 'own');
    git(api, 'worktree', 'add', '--quiet', own);
    rmSync(own, { recursive: true });

    // Act
    one.live.delete();

    // Assert
    await vi.waitFor(() => {
      expect(worktreesOf(api)).toEqual([`worktree ${api}`, `worktree ${own}`, `worktree ${path.join(other.folder, 'api')}`]);
      expect(branchesOf(api)).toEqual([`cortex/${other.id.slice(0, 8)}`, 'main', 'own']);
    });
    expect(existsSync(one.folder)).toBe(false);
  });

  it('are those its project had when its agent began, whatever it is connected to later', async () => {
    // Arrange
    await connect('acme/api');
    const thread = follow();
    thread.live.send('Hi');
    await agentStarts();
    agents[0]?.emit({ type: 'turn_started' }, sessionResumable('one'), turnEnded());
    await thread.isTold({ type: 'turn_ended' });

    // Act
    await connect('acme/web');
    const [connected] = services.projectService.find(project.id)?.repositories ?? [];
    services.repositoryService.disconnect(project.id, connected?.id ?? '');
    await services.close();
    services = start();
    services.open(thread.id).send('Go on');
    await agentStarts();

    // Assert
    expect(services.threads.repositoriesOf(thread.id)).toEqual(['api']);
    expect(existsSync(path.join(thread.folder, 'api/README.md'))).toBe(true);
    expect(existsSync(path.join(thread.folder, 'web'))).toBe(false);
  });

  it('hold the agent back when one cannot be reached, which the thread says, until the next message gets them', async () => {
    // Arrange
    const [api, web] = [await connect('acme/api'), await connect('acme/web')];
    const url = git(web, 'remote', 'get-url', 'origin');
    git(web, 'remote', 'set-url', 'origin', path.join(repositories.root, 'gone'));
    const thread = follow();

    // Act and assert
    thread.live.send('Hi');
    await thread.isTold({ type: 'agent_failed', message: expect.stringContaining('Could not get the latest of web: ') as string });
    expect(agents).toEqual([]);
    expect(thread.live.status).not.toBe('working');

    git(web, 'remote', 'set-url', 'origin', url);
    thread.live.send('Again');
    await agentStarts();
    expect(services.threads.repositoriesOf(thread.id)).toEqual(['api', 'web']);
    expect(worktreesOf(api)).toHaveLength(2);
  });

  it('are waited for no longer once the thread is stopped, and a message that waited then gets them', async () => {
    const api = await connect('acme/api');
    const thread = follow();

    thread.live.send('Hi');
    thread.live.send('Rather this');
    await thread.live.stop();

    await thread.isTold({ type: 'turn_ended', outcome: 'stopped' });
    await agentStarts();
    expect(agents[0]?.sent).toEqual(['Rather this']);
    expect(worktreesOf(api)).toHaveLength(2);
  });

  it('are not left behind by a thread that is deleted while it gets them', async () => {
    const api = await connect('acme/api');
    const thread = follow();

    thread.live.send('Hi');
    thread.live.delete();
    await services.close();

    await vi.waitFor(() => {
      expect(existsSync(thread.folder)).toBe(false);
      expect(worktreesOf(api)).toHaveLength(1);
      expect(branchesOf(api)).toEqual(['main']);
    });
    expect(agents).toEqual([]);
  });

  it('are taken out as the server starts when it was stopped before they were', async () => {
    // Arrange
    const api = await connect('acme/api');
    const thread = follow();
    thread.live.send('Hi');
    await agentStarts();
    await services.close();
    daos.threadDao.delete({ id: thread.id });
    rmSync(thread.folder, { recursive: true });

    // Act
    services = start();

    // Assert
    await vi.waitFor(() => {
      expect(branchesOf(api)).toEqual(['main']);
    });
  });

  it('are waited for by the user while one is still cloned', async () => {
    repositories.onGithub('acme/api');
    repositories.set('slow', true);
    await services.repositoryService.connect(project.id, { from: 'github', name: 'acme/api' });
    const thread = follow();

    thread.live.send('Hi');

    await thread.isTold({ type: 'agent_failed', message: 'api is still being cloned. Send your message again once it is there.' });
  });
});
