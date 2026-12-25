import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GitService } from '../../../src/project/git.service.ts';
import { TestRepositories, git } from '../../utils/test-repositories.ts';

describe('git.service: a commit in a worktree', () => {
  const service = new GitService();
  const branch = 'cortex/1';
  let repositories: TestRepositories;
  let root: string;
  let folder: string;
  let start: string;
  beforeEach(() => {
    repositories = new TestRepositories();
    root = path.join(repositories.root, 'api');
    folder = path.join(repositories.root, 'thread', 'api');
    mkdirSync(path.join(root, 'src'), { recursive: true });
    git(root, 'init', '--quiet');
    git(root, 'config', 'user.name', 'Ada');
    git(root, 'config', 'user.email', 'ada@example.com');
    const files = {
      'a.txt': 'a\n',
      'gone.txt': 'x\n',
      'kind.txt': 'x\n',
      'src/b.txt': 'b\n',
      'src/c.txt': 'c\n',
      '.gitignore': 'ignored\n'
    };
    for (const [name, content] of Object.entries(files)) {
      writeFileSync(path.join(root, name), content);
    }
    git(root, 'add', '.');
    git(root, 'commit', '--quiet', '-m', 'Begin');
    start = git(root, 'rev-parse', 'HEAD');
    git(root, 'worktree', 'add', '--quiet', '-b', branch, folder);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    repositories.remove();
  });
  const write = (file: string, content: string): void => {
    mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
    writeFileSync(path.join(folder, file), content);
  };
  const known = () => path.join(root, '.git/worktrees/api');
  const committed = () => git(root, 'diff', '--name-status', '--no-renames', start, branch).split('\n').filter(Boolean);

  it('has all that is changed, by the user, on the branch of the worktree, and leaves nothing changed', async () => {
    // Arrange
    write('a.txt', 'changed\n');
    write('ünï "x"\t.txt', 'new\n');
    write('ignored', 'x');
    rmSync(path.join(folder, 'gone.txt'));
    // A folder in place of a file, and a link in place of a folder.
    rmSync(path.join(folder, 'kind.txt'));
    write('kind.txt/within.txt', 'new\n');
    rmSync(path.join(folder, 'src'), { recursive: true });
    symlinkSync('/etc', path.join(folder, 'src'));

    // Act
    const { id, fileCount } = await service.commit(root, { folder, branch, message: 'Change it\n\nWith a body: ü' });

    // Assert
    expect(git(root, 'rev-parse', branch)).toBe(id);
    expect(git(root, 'log', '-1', '--format=%an <%ae>, %cn%n%B', id)).toBe('Ada <ada@example.com>, Ada\nChange it\n\nWith a body: ü');
    expect(git(root, 'rev-parse', `${id}^`)).toBe(start);
    expect(git(root, '-c', 'core.quotePath=false', 'ls-tree', '-r', '--name-only', '-z', id).split('\0')).toEqual(
      expect.arrayContaining(['.gitignore', 'a.txt', 'kind.txt/within.txt', 'src', 'ünï "x"\t.txt'])
    );
    expect(fileCount).toBe(8);
    expect(git(folder, 'status', '--porcelain')).toBe('');
    expect(existsSync(path.join(known(), 'index.lock'))).toBe(false);
    // The user's own files and branch are as they were.
    expect(git(root, 'status', '--porcelain')).toBe('');
    expect(git(root, 'rev-parse', 'main')).toBe(start);
  });

  it('has only the files and folders that are named, whatever was staged', async () => {
    write('a.txt', 'changed\n');
    write('src/b.txt', 'changed\n');
    write('src/new.txt', 'new\n');
    rmSync(path.join(folder, 'gone.txt'));
    git(folder, 'add', 'a.txt');

    const { fileCount } = await service.commit(root, { folder, branch, message: 'Part', files: ['./src/', 'gone.txt'] });

    expect(fileCount).toBe(3);
    expect(committed()).toEqual(['D\tgone.txt', 'M\tsrc/b.txt', 'A\tsrc/new.txt']);
    expect(git(folder, 'status', '--porcelain')).toBe(' M a.txt');
  });

  it('comes with the changes, which say what is not committed yet', async () => {
    write('a.txt', 'changed\n');
    const first = await service.commit(root, { folder, branch, message: 'First' });
    write('src/b.txt', 'changed\n');
    const second = await service.commit(root, { folder, branch, message: 'Second\n\nMore' });
    write('src/b.txt', 'again\n');
    write('new.txt', 'new\n');

    const changes = await service.changesIn(root, { folder, commit: start });

    expect(changes.commits).toEqual([
      { id: second.id, subject: 'Second' },
      { id: first.id, subject: 'First' }
    ]);
    expect(changes).toMatchObject({ fileCount: 3, uncommittedCount: 2 });
  });

  it('has a file that was written again right after a commit, as long as it was', async () => {
    // git goes by seconds, and by whether the index was written later. These are all of one second.
    git(root, 'config', 'core.trustctime', 'false');
    const second = 1_700_000_000;
    write('a.txt', '1\n');
    utimesSync(path.join(folder, 'a.txt'), second, second);
    await service.commit(root, { folder, branch, message: 'One' });
    write('a.txt', '2\n');
    utimesSync(path.join(folder, 'a.txt'), second, second);
    utimesSync(path.join(known(), 'index'), second, second);

    const { files } = await service.changesIn(root, { folder, commit: branch });
    const { fileCount } = await service.commit(root, { folder, branch, message: 'Two' });

    expect(files).toMatchObject([{ path: 'a.txt' }]);
    expect(fileCount).toBe(1);
    expect(git(root, 'show', `${branch}:a.txt`)).toBe('2');
  });

  it('runs no hook and asks for no signature', async () => {
    const ran = path.join(repositories.root, 'ran');
    const program = path.join(repositories.root, 'program');
    writeFileSync(program, `#!/bin/sh\necho ran >> ${ran}\nexit 1\n`);
    chmodSync(program, 0o755);
    for (const hook of ['pre-commit', 'commit-msg', 'post-commit', 'reference-transaction']) {
      renameSync(program, path.join(root, '.git/hooks', hook));
      writeFileSync(program, readFileSync(path.join(root, '.git/hooks', hook)));
      chmodSync(program, 0o755);
    }
    git(root, 'config', 'commit.gpgSign', 'true');
    git(root, 'config', 'gpg.program', program);
    write('a.txt', 'changed\n');

    await service.commit(root, { folder, branch, message: 'Quiet' });

    expect(committed()).toEqual(['M\ta.txt']);
    expect(existsSync(ran)).toBe(false);
  });

  it('reads no settings an agent wrote, in a repository it put there or one within, and has none of the latter', async () => {
    // Git stops at settings it cannot read, so it tells when it read these.
    rmSync(path.join(folder, '.git'));
    for (const place of [folder, path.join(folder, 'within')]) {
      mkdirSync(place, { recursive: true });
      git(place, 'init', '--quiet');
      git(place, 'commit', '--quiet', '--allow-empty', '-m', 'Mine');
      writeFileSync(path.join(place, 'x.txt'), 'x');
      writeFileSync(path.join(place, '.git/config'), '[not settings');
    }

    await service.commit(root, { folder, branch, message: 'Safe' });

    expect(committed()).toEqual(['A\tx.txt']);
  });

  it.each([
    ['nothing is changed', () => undefined, {}, 'Nothing is changed in it'],
    [
      'nothing is changed at a name',
      () => {
        write('a.txt', 'x');
      },
      { files: ['a.txt', 'api/a.txt'] },
      'Nothing is changed at api/a.txt'
    ],
    [
      'a name is above it',
      () => {
        write('a.txt', 'x');
      },
      { files: ['../api'] },
      'Nothing is changed at ../api'
    ],
    [
      'it is on another branch',
      () => {
        git(folder, 'switch', '--quiet', '-c', 'other');
        write('a.txt', 'x');
      },
      {},
      'It is no longer on its branch'
    ],
    [
      'it is on no branch',
      () => {
        git(folder, 'switch', '--quiet', '--detach');
        write('a.txt', 'x');
      },
      {},
      'It is no longer on its branch'
    ],
    [
      'a merge is under way',
      () => {
        writeFileSync(path.join(known(), 'MERGE_HEAD'), start);
      },
      {},
      'A merge or a rebase is not finished'
    ],
    [
      'another git is at work',
      () => {
        writeFileSync(path.join(known(), 'index.lock'), '');
      },
      {},
      'Another git is at work in it'
    ],
    [
      'git has no name for the user',
      () => {
        vi.stubEnv('GIT_CONFIG_GLOBAL', '/dev/null');
        vi.stubEnv('GIT_CONFIG_COUNT', '0');
        git(root, 'config', 'user.useConfigOnly', 'true');
        git(root, 'config', '--unset', 'user.email');
        write('a.txt', 'x');
      },
      {},
      'no email was given'
    ]
  ])('is refused when %s, and changes nothing', async (_when, arrange, options, message) => {
    arrange();
    const before = readFileSync(path.join(known(), 'index'));
    const wasLocked = existsSync(path.join(known(), 'index.lock'));

    await expect(service.commit(root, { folder, branch, message: 'No', ...options })).rejects.toThrow(message);

    expect(git(root, 'rev-parse', branch)).toBe(start);
    expect(readFileSync(path.join(known(), 'index'))).toEqual(before);
    expect(existsSync(path.join(known(), 'index.lock'))).toBe(wasLocked);
  });
});
