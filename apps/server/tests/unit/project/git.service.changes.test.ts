import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { GitService } from '../../../src/project/git.service.ts';
import { FILES_SENT, FILE_LINES_SENT } from '../../../src/project/project.constants.ts';
import { TestRepositories, git } from '../../utils/test-repositories.ts';

const lines = (count: number): string => Array.from({ length: count }, (_, line) => `${String(line + 1)}\n`).join('');

describe('git.service: what is changed in a worktree', () => {
  const service = new GitService();
  let repositories: TestRepositories;
  let root: string;
  let folder: string;
  let commit: string;
  beforeEach(() => {
    repositories = new TestRepositories();
    root = path.join(repositories.root, 'api');
    folder = path.join(repositories.root, 'thread', 'api');
    mkdirSync(root);
    git(root, 'init', '--quiet');
    const files = { 'a.txt': lines(20), 'moved.txt': lines(30), 'gone.txt': 'x\n', 'kind.txt': 'x\n', '.gitignore': 'ignored\n' };
    for (const [name, content] of Object.entries(files)) {
      writeFileSync(path.join(root, name), content);
    }
    writeFileSync(path.join(root, 'logo.png'), Buffer.from([0, 1, 2]));
    git(root, 'add', '.');
    git(root, 'commit', '--quiet', '-m', 'Begin');
    commit = git(root, 'rev-parse', 'HEAD');
    git(root, 'worktree', 'add', '--quiet', '-b', 'cortex/1', folder);
  });
  afterEach(() => {
    repositories.remove();
  });
  const write = (file: string, content: string | Buffer): void => {
    writeFileSync(path.join(folder, file), content);
  };
  const known = () => path.join(root, '.git/worktrees/api');

  it('is nothing in a new one', async () => {
    const changes = await service.changesIn(root, { folder, commit });

    expect(changes).toEqual({ files: [], fileCount: 0, additions: 0, deletions: 0, commits: [], uncommittedCount: 0 });
  });

  it('is each file that was changed, added, renamed or deleted, by path, and none that git ignores', async () => {
    // Arrange
    write('a.txt', lines(20).replace('5\n', 'five\n'));
    write('ünï "x"\t.txt', 'diff --git a/x b/x\n \n');
    write('empty.txt', '');
    write('ignored', 'x');
    write('logo.png', Buffer.from([0, 1, 2, 3]));
    renameSync(path.join(folder, 'moved.txt'), path.join(folder, 'new.txt'));
    rmSync(path.join(folder, 'gone.txt'));
    rmSync(path.join(folder, 'kind.txt'));
    symlinkSync('/etc/passwd', path.join(folder, 'kind.txt'));
    const before = readFileSync(path.join(known(), 'index'));

    // Act
    const { files, ...counts } = await service.changesIn(root, { folder, commit });

    // Assert
    const plain = { previousPath: null, size: null };
    expect(files).toEqual([
      {
        ...plain,
        path: 'a.txt',
        change: 'modified',
        additions: 1,
        deletions: 1,
        hunks: '@@ -2,7 +2,7 @@\n 2\n 3\n 4\n-5\n+five\n 6\n 7\n 8\n'
      },
      { ...plain, path: 'empty.txt', change: 'added', additions: 0, deletions: 0, hunks: null },
      { ...plain, path: 'gone.txt', change: 'deleted', additions: 0, deletions: 1, hunks: '@@ -1 +0,0 @@\n-x\n' },
      {
        ...plain,
        path: 'kind.txt',
        change: 'modified',
        additions: 1,
        deletions: 1,
        hunks: '@@ -1 +0,0 @@\n-x\n@@ -0,0 +1 @@\n+/etc/passwd\n\\ No newline at end of file\n'
      },
      { ...plain, path: 'logo.png', change: 'modified', additions: 0, deletions: 0, hunks: null, size: { before: 3, after: 4 } },
      { ...plain, path: 'new.txt', previousPath: 'moved.txt', change: 'renamed', additions: 0, deletions: 0, hunks: null },
      {
        ...plain,
        path: 'ünï "x"\t.txt',
        change: 'added',
        additions: 2,
        deletions: 0,
        hunks: '@@ -0,0 +1,2 @@\n+diff --git a/x b/x\n+ \n'
      }
    ]);
    expect(counts).toEqual({ fileCount: 7, additions: 4, deletions: 3, commits: [], uncommittedCount: 7 });
    // The repository is as it was.
    expect(readFileSync(path.join(known(), 'index'))).toEqual(before);
    expect(readdirSync(known()).filter((name) => name.startsWith('cortex-'))).toEqual([]);
  });

  it('includes what was committed since, and is of the commit it is on when where it began is not known', async () => {
    write('a.txt', 'one\n');
    git(folder, 'commit', '--quiet', '-am', 'More');

    const [since, now] = [await service.changesIn(root, { folder, commit }), await service.changesIn(root, { folder, commit: null })];

    expect(since.files.map((file) => file.path)).toEqual(['a.txt']);
    expect(now.files).toEqual([]);
  });

  it('reads no settings an agent wrote, in a repository it put there or one within, as those can name programs', async () => {
    // Arrange: git stops at settings it cannot read, so it tells when it read these.
    const repositoryIn = (place: string, commits = true): void => {
      mkdirSync(place, { recursive: true });
      git(place, 'init', '--quiet');
      if (commits) {
        writeFileSync(path.join(place, 'x.txt'), 'x');
        git(place, 'add', 'x.txt');
        git(place, 'commit', '--quiet', '-m', 'Begin');
      }
      writeFileSync(path.join(place, '.git/config'), '[not settings');
    };
    rmSync(path.join(folder, '.git'));
    repositoryIn(folder);
    repositoryIn(path.join(folder, 'within'));
    repositoryIn(path.join(folder, 'without-commits'), false);
    write('a.txt', 'changed\n');

    // Act
    const { files } = await service.changesIn(root, { folder, commit });

    // Assert
    expect(files.map((file) => file.path)).toEqual(['a.txt', 'x.txt']);
    expect(() => git(folder, 'status')).toThrow('bad config');
  });

  it('runs none of the programs the user has git show a diff with', async () => {
    const ran = path.join(repositories.root, 'ran');
    const program = path.join(repositories.root, 'program');
    writeFileSync(program, `#!/bin/sh\necho ran >> ${ran}\n`);
    chmodSync(program, 0o755);
    for (const setting of ['core.fsmonitor', 'diff.external', 'diff.mine.textconv']) {
      git(root, 'config', setting, program);
    }
    write('.gitattributes', '* diff=mine\n');
    write('a.txt', 'changed\n');

    const { files } = await service.changesIn(root, { folder, commit });

    expect(files[1]?.hunks).toContain('+changed');
    expect(existsSync(ran)).toBe(false);
  });

  it('is told without the lines of a file that is very long or very big, and without the last of very many files', async () => {
    write('a.txt', lines(FILE_LINES_SENT + 21));
    write('big.txt', 'x'.repeat(600 * 1024));
    mkdirSync(path.join(folder, 'many'));
    for (let file = 0; file < FILES_SENT; file += 1) {
      write(`many/${String(file)}`, 'x\n');
    }

    const { files, fileCount } = await service.changesIn(root, { folder, commit });

    expect(files).toHaveLength(FILES_SENT);
    expect(fileCount).toBe(FILES_SENT + 2);
    expect(files[0]).toMatchObject({ path: 'a.txt', additions: FILE_LINES_SENT + 1, hunks: null, size: null });
    expect(files[1]).toMatchObject({ path: 'big.txt', additions: 0, hunks: null, size: { before: null, after: 600 * 1024 } });
    expect(files[2]).toMatchObject({ path: 'many/0', hunks: '@@ -0,0 +1 @@\n+x\n' });
  });

  it('is written the same whatever the settings of the user', async () => {
    for (const setting of [
      'diff.noprefix=true',
      'diff.context=0',
      'color.ui=always',
      'diff.renames=false',
      'diff.suppressBlankEmpty=true'
    ]) {
      const [name = '', value = ''] = setting.split('=');
      git(root, 'config', name, value);
    }
    write('a.txt', lines(20).replace('5\n', 'five\n'));

    const { files } = await service.changesIn(root, { folder, commit });

    expect(files[0]?.hunks).toBe('@@ -2,7 +2,7 @@\n 2\n 3\n 4\n-5\n+five\n 6\n 7\n 8\n');
  });

  it('is refused for a folder that is a link by now, or that its repository does not know', async () => {
    const aside = path.join(repositories.root, 'aside');
    renameSync(folder, aside);
    symlinkSync(aside, folder);

    await expect(service.changesIn(root, { folder, commit })).rejects.toThrow('Its folder is gone');
    await expect(service.changesIn(root, { folder: aside, commit })).rejects.toThrow('Its repository no longer knows of it');
  });
});
