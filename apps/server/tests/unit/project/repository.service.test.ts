import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { NewRepository, Project } from '@cortex/protocol';

import { fakeHarnesses } from '../../utils/fake-harness.ts';
import { fakeWorkspace } from '../../utils/fake-workspace.ts';
import { type TestDb, createTestDb } from '../../utils/test-db.ts';
import { TestRepositories, git } from '../../utils/test-repositories.ts';
import { startThreadServices } from '../../utils/thread-services.ts';

describe('repository.service', () => {
  let daos: TestDb;
  let repositories: TestRepositories;
  let services: ReturnType<typeof startThreadServices>;
  let project: Project;
  const start = () =>
    startThreadServices(daos, { harnessService: fakeHarnesses(daos.db).harnesses, workspaceService: fakeWorkspace(), repositories });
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

  const connect = (wanted: NewRepository) => services.repositoryService.connect(project.id, wanted);
  const connected = () => services.projectService.find(project.id)?.repositories ?? [];
  const becomes = (status: string) =>
    vi.waitFor(() => {
      expect(connected()[0]?.status).toBe(status);
    });

  it('connects a folder, from anywhere in it, at the default branch of its remote, whichever is checked out', async () => {
    // Arrange
    repositories.onGithub('acme/api');
    const folder = repositories.cloned('acme/api');
    git(folder, 'switch', '--quiet', '-c', 'mine');
    mkdirSync(path.join(folder, 'src'));

    // Act
    const repository = await connect({ from: 'folder', folder: path.join(folder, 'src') });

    // Assert
    expect(repository).toMatchObject({ name: 'api', folder, branch: 'main', status: 'ready', error: null });
    expect(connected()).toEqual([repository]);
    expect(git(folder, 'branch', '--show-current')).toBe('mine');
  });

  it.each([
    ['WRITE', true],
    ['READ', false]
  ])('says of a folder that is from GitHub what a login with %s there may do', async (permission, canPush) => {
    // Arrange
    repositories.onGithub('acme/api', permission);
    const folder = repositories.cloned('acme/api');
    // What it is fetched from is the stand-in all the same.
    git(folder, 'config', `url.${path.join(repositories.root, 'github')}/.insteadOf`, 'https://github.com/');
    git(folder, 'remote', 'set-url', 'origin', 'https://github.com/acme/api');

    // Act
    const repository = await connect({ from: 'folder', folder });

    // Assert
    expect(repository).toMatchObject({ githubName: 'acme/api', canPush });
  });

  it('connects a repository with no remote at the branch that is checked out', async () => {
    const folder = path.join(repositories.root, 'work/acme/api');
    repositories.onGithub('acme/api');
    git(folder, 'remote', 'remove', 'origin');

    expect(await connect({ from: 'folder', folder })).toMatchObject({ branch: 'main', githubName: null, canPush: null });
  });

  it('clones from GitHub into the folder that is chosen, and says so when it is there', async () => {
    // Arrange
    repositories.onGithub('acme/api', 'READ');
    const parentFolder = path.join(repositories.root, 'my code');
    const changed = vi.fn();
    services.repositoryService.onRepositoriesChange(changed);

    // Act
    const cloning = await connect({ from: 'github', name: 'acme/api', parentFolder });
    await becomes('ready');

    // Assert
    const folder = path.join(parentFolder, 'api');
    expect(cloning).toMatchObject({ name: 'api', folder, status: 'cloning', branch: null, githubName: 'acme/api', canPush: false });
    expect(connected()).toEqual([{ ...cloning, status: 'ready', branch: 'main' }]);
    expect(readFileSync(path.join(folder, 'README.md'), 'utf8')).toBe('acme/api');
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it('clones into its own folder for them when none is chosen, and leaves the clone when it lets go of it', async () => {
    repositories.onGithub('acme/api');

    const { id, folder } = await connect({ from: 'github', name: 'acme/api' });
    await becomes('ready');
    services.repositoryService.disconnect(project.id, id);

    expect(folder).toBe(path.join(repositories.clonesFolder, 'acme/api'));
    expect(connected()).toEqual([]);
    expect(existsSync(path.join(folder, 'README.md'))).toBe(true);
  });

  it('never clones over what is in the folder, and clones again once that is out of the way', async () => {
    // Arrange
    repositories.onGithub('acme/api');
    const inTheWay = path.join(repositories.clonesFolder, 'acme/api');
    mkdirSync(inTheWay, { recursive: true });
    writeFileSync(path.join(inTheWay, 'notes.txt'), 'mine');

    // Act and assert
    const { id } = await connect({ from: 'github', name: 'acme/api' });
    await becomes('failed');
    expect(connected()[0]?.error).toContain('There is already something else in');
    expect(readFileSync(path.join(inTheWay, 'notes.txt'), 'utf8')).toBe('mine');

    rmSync(inTheWay, { recursive: true });
    services.repositoryService.retry(project.id, id);
    await becomes('ready');
    expect(() => services.repositoryService.retry(project.id, id)).toThrow('has not failed');
  });

  it('takes a clone that is there already, as of another project or of an attempt that did not get to its branch', async () => {
    // Arrange
    repositories.onGithub('acme/api');
    const finance = services.projectService.create({ name: 'Finance' });
    const { folder } = await connect({ from: 'github', name: 'acme/api' });
    await becomes('ready');
    writeFileSync(path.join(folder, 'mine.txt'), 'mine');
    git(folder, 'config', `url.${path.join(repositories.root, 'github')}/.insteadOf`, 'https://github.com/');
    git(folder, 'remote', 'set-url', 'origin', 'https://github.com/acme/api');

    // Act
    await services.repositoryService.connect(finance.id, { from: 'github', name: 'acme/api' });

    // Assert
    await vi.waitFor(() => {
      expect(services.projectService.find(finance.id)?.repositories).toMatchObject([{ status: 'ready', folder }]);
    });
    expect(existsSync(path.join(folder, 'mine.txt'))).toBe(true);
  });

  it('refuses a worktree of a repository the project has', async () => {
    repositories.onGithub('acme/api');
    const folder = repositories.cloned('acme/api');
    const worktree = path.join(repositories.root, 'code/api-feature');
    git(folder, 'worktree', 'add', '--quiet', worktree);
    await connect({ from: 'folder', folder });

    await expect(connect({ from: 'folder', folder: worktree })).rejects.toThrow('has that repository already');
  });

  it('says that git is missing when it is', async () => {
    vi.stubEnv('PATH', '/nowhere');
    try {
      await expect(connect({ from: 'folder', folder: repositories.root })).rejects.toThrow('Git is not installed');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('ends a clone that is let go of', async () => {
    repositories.onGithub('acme/api');
    repositories.set('slow', true);

    const { id, folder } = await connect({ from: 'github', name: 'acme/api' });
    services.repositoryService.disconnect(project.id, id);
    await services.repositoryService.close();

    expect(connected()).toEqual([]);
    expect(existsSync(folder)).toBe(false);
  });

  it('says after a restart that a clone the server was stopped in failed', async () => {
    repositories.onGithub('acme/api');
    repositories.set('slow', true);
    await connect({ from: 'github', name: 'acme/api' });
    await services.close();

    services = start();

    expect(connected()).toMatchObject([{ status: 'failed', error: 'Cortex was stopped while it was cloning' }]);
  });

  it('refuses what GitHub does not have for the login, and everything without one', async () => {
    await expect(connect({ from: 'github', name: 'acme/none' })).rejects.toThrow('GitHub has no acme/none, or your login does not see it.');

    repositories.set('logged-out', true);
    await expect(connect({ from: 'github', name: 'acme/api' })).rejects.toThrow('gh auth login');
    expect(connected()).toEqual([]);
  });

  it('refuses a second repository of a name in a project, in any case, and takes it in another project', async () => {
    repositories.onGithub('acme/api');
    repositories.onGithub('other/API');
    const [folder, other] = [repositories.cloned('acme/api'), repositories.cloned('other/API')];
    await connect({ from: 'folder', folder });

    await expect(connect({ from: 'folder', folder: other })).rejects.toThrow('already has a repository named api');

    const finance = services.projectService.create({ name: 'Finance' });
    await services.repositoryService.connect(finance.id, { from: 'folder', folder: other });
    expect(connected()).toHaveLength(1);
  });

  it('refuses a folder it cannot start threads from, and says why', async () => {
    // Arrange
    repositories.onGithub('acme/api');
    const unreachable = repositories.cloned('acme/api');
    git(unreachable, 'remote', 'set-url', 'origin', path.join(repositories.root, 'gone'));
    const plain = path.join(repositories.root, 'plain');
    const empty = path.join(repositories.root, 'empty');
    mkdirSync(plain);
    git(repositories.root, 'init', '--quiet', empty);
    const written = path.join(repositories.agentFolders[0] ?? '', 'thread/api');
    git(repositories.root, 'clone', '--quiet', path.join(repositories.root, 'github/acme/api'), written);

    // Act and assert
    const refusals = [
      [path.join(repositories.root, 'none'), 'There is no folder'],
      [plain, `${plain} is not a git repository. Choose a folder that is one.`],
      [empty, 'no commits yet'],
      [unreachable, 'does not appear to be a git repository'],
      [written, 'Agents can change what is in']
    ] as const;
    for (const [folder, why] of refusals) {
      await expect(connect({ from: 'folder', folder })).rejects.toThrow(why);
    }
    expect(connected()).toEqual([]);
  });
});
