import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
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
    const { harnesses, agents: started } = fakeHarnesses(daos.db);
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
  const connect = async (name: string, setupCommand = ''): Promise<string> => {
    repositories.onGithub(name);
    const folder = repositories.cloned(name);
    await services.repositoryService.connect(project.id, { from: 'folder', folder, setupCommand });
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
    expect(services.worktreeService.listOf(thread.id).map(({ name }) => name)).toEqual(['api']);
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
    expect(services.worktreeService.listOf(thread.id).map(({ name }) => name)).toEqual(['api', 'web']);
    expect(worktreesOf(api)).toHaveLength(2);
    expect(agents[0]?.sent).toEqual(['Hi\n\nAgain']);
    expect(thread.events.map(({ type }) => type)).not.toContain('agent_reset');
  });

  it('are waited for no longer once the thread is stopped, and a message that waited then gets them', async () => {
    const api = await connect('acme/api');
    const thread = follow();

    thread.live.send('Hi');
    thread.live.send('Rather this');
    await thread.live.stop();

    await thread.isTold({ type: 'turn_ended', outcome: 'stopped' });
    await agentStarts();
    // None had an agent yet, so the first one is told both.
    expect(agents[0]?.sent).toEqual(['Hi\n\nRather this']);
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

  it('are each set up with its command before the agent starts, which is told so', async () => {
    // Arrange: a file as a package manager links it to its store.
    const store = path.join(repositories.root, 'store.js');
    writeFileSync(store, 'shared');
    await connect('acme/api', `pwd > where.txt && ln ${store} linked.js`);
    await connect('acme/web');
    const thread = follow();

    // Act
    thread.live.send('Hi');
    await agentStarts();

    // Assert
    const folder = path.join(thread.folder, 'api');
    expect(readFileSync(path.join(folder, 'where.txt'), 'utf8')).toBe(`${folder}\n`);
    writeFileSync(path.join(folder, 'linked.js'), 'changed by the agent');
    expect(readFileSync(store, 'utf8')).toBe('shared');
    expect(existsSync(path.join(thread.folder, 'web/where.txt'))).toBe(false);
    expect(agents[0]?.profile.instructions).toContain(`- api/, set up already with: pwd > where.txt`);
    await thread.isTold({
      type: 'agent_trouble',
      message: expect.stringMatching(/^Getting the latest api and web, then running "pwd/) as string
    });
  });

  it('hold the agent back when one cannot be set up, and are made anew once its command is another', async () => {
    const api = await connect('acme/api', 'touch half; echo working; echo "no such package" >&2; exit 7');
    const [connected] = services.projectService.find(project.id)?.repositories ?? [];
    const thread = follow();

    thread.live.send('Hi');
    await thread.isTold({
      type: 'agent_failed',
      message: expect.stringMatching(/^Could not set up api with .*working\nno such package$/s) as string
    });
    expect(agents).toEqual([]);
    expect(worktreesOf(api)).toHaveLength(1);

    services.repositoryService.update(project.id, connected?.id ?? '', { setupCommand: 'touch whole' });
    thread.live.send('Again');
    await agentStarts();
    expect(existsSync(path.join(thread.folder, 'api/whole'))).toBe(true);
    expect(existsSync(path.join(thread.folder, 'api/half'))).toBe(false);
  });

  it.each(['stopped', 'closed'] as const)('are no longer set up once the thread is %s, and leave nothing', async (how) => {
    const mark = path.join(repositories.root, 'started');
    const api = await connect('acme/api', `touch ${mark}; sleep 60; touch ${mark}-ended`);
    const thread = follow();
    thread.live.send('Hi');
    await vi.waitFor(() => {
      expect(existsSync(mark)).toBe(true);
    });

    await (how === 'stopped' ? thread.live.stop() : services.close());

    await vi.waitFor(() => {
      expect(worktreesOf(api)).toHaveLength(1);
      expect(existsSync(path.join(thread.folder, 'api'))).toBe(false);
    });
    expect(agents).toEqual([]);
  });

  it('are taken out with the folder as the server starts when it was stopped before they were, whatever is left of them', async () => {
    // Arrange
    const api = await connect('acme/api');
    const thread = follow();
    thread.live.send('Hi');
    await agentStarts();
    await services.close();
    daos.threadDao.delete({ id: thread.id });
    // As a removal that was cut short, or an agent, leaves it.
    rmSync(path.join(thread.folder, 'api/.git'));

    // Act
    services = start();

    // Assert
    await vi.waitFor(() => {
      expect(branchesOf(api)).toEqual(['main']);
    });
    expect(existsSync(thread.folder)).toBe(false);
  });

  it('are taken out before the server has closed, when it closes as they are being', async () => {
    const api = await connect('acme/api');
    const thread = follow();
    thread.live.send('Hi');
    await agentStarts();

    thread.live.delete();
    await services.close();

    expect(existsSync(thread.folder)).toBe(false);
    expect(branchesOf(api)).toEqual(['main']);
  });

  it('are taken out later when their repository is not there as the thread is deleted', async () => {
    // Arrange
    const api = await connect('acme/api');
    const thread = follow();
    thread.live.send('Hi');
    await agentStarts();
    renameSync(api, `${api}-away`);

    // Act
    thread.live.delete();
    await vi.waitFor(() => {
      expect(existsSync(thread.folder)).toBe(false);
    });
    await services.close();
    renameSync(`${api}-away`, api);
    services = start();

    // Assert
    await vi.waitFor(() => {
      expect(branchesOf(api)).toEqual(['main']);
    });
  });

  it('are got without a change to what the user has, whatever their settings have a fetch do', async () => {
    // Arrange
    const api = await connect('acme/api');
    writeFileSync(path.join(api, 'mine.txt'), 'not pushed');
    git(api, 'add', '.');
    git(api, 'commit', '--quiet', '-m', 'Mine');
    const mine = git(api, 'rev-parse', 'main');
    git(api, 'switch', '--quiet', '-c', 'other');
    git(api, 'config', 'remote.origin.fetch', '+refs/heads/*:refs/heads/*');
    repositories.push('acme/api', 'new.txt', 'pushed since');
    const thread = follow();

    // Act
    thread.live.send('Hi');
    await agentStarts();

    // Assert
    expect(git(api, 'rev-parse', 'main')).toBe(mine);
    expect(existsSync(path.join(thread.folder, 'api/new.txt'))).toBe(true);
    expect(existsSync(path.join(thread.folder, 'api/mine.txt'))).toBe(false);
  });

  it('do not come to a thread that has begun when its session is forgotten', async () => {
    // Arrange
    const thread = follow();
    thread.live.send('Hi');
    await agentStarts();
    agents[0]?.emit({ type: 'turn_started' }, sessionResumable('one'), turnEnded());
    await thread.isTold({ type: 'turn_ended' });
    await connect('acme/api');

    // Act
    thread.live.startAnew();
    thread.live.send('Go on');
    await agentStarts(2);

    // Assert
    expect(existsSync(path.join(thread.folder, 'api'))).toBe(false);
    expect(agents[1]?.sent).toEqual(['Go on']);
    await thread.isTold({ type: 'agent_reset' });
  });

  it('start from the branch the remote has by then, which the project then shows', async () => {
    await connect('acme/api');
    const remote = path.join(repositories.root, 'github/acme/api');
    git(remote, 'branch', 'release/next', 'main');
    git(remote, 'symbolic-ref', 'HEAD', 'refs/heads/release/next');

    follow().live.send('Hi');
    await agentStarts();

    expect(services.projectService.find(project.id)?.repositories).toMatchObject([{ branch: 'release/next' }]);
  });

  it('are waited for by the user while one is still cloned', async () => {
    repositories.onGithub('acme/api');
    repositories.set('slow', true);
    await services.repositoryService.connect(project.id, { from: 'github', name: 'acme/api' });
    const thread = follow();

    thread.live.send('Hi');

    await thread.isTold({ type: 'agent_failed', message: 'api is still being cloned. Send your message again once it is there.' });
  });

  it('are compared with where they began, each by itself, also once its repository is gone', async () => {
    // Arrange
    const [, web] = [await connect('acme/api'), await connect('acme/web')];
    const thread = follow();
    expect(await services.pullRequestService.diffOf(thread.id)).toEqual([]);
    thread.live.send('Hi');
    await agentStarts();
    repositories.push('acme/api', 'new.txt', 'pushed since');
    writeFileSync(path.join(thread.folder, 'api/README.md'), 'changed\n');
    renameSync(web, `${web}-elsewhere`);

    // Act
    const diffs = await services.pullRequestService.diffOf(thread.id);

    // Assert
    expect(diffs).toMatchObject([
      { name: 'api', fileCount: 1, additions: 1, deletions: 1, files: [{ path: 'README.md', change: 'modified' }], error: null },
      { name: 'web', fileCount: 0, files: [], error: expect.any(String) as string }
    ]);
  });
});
