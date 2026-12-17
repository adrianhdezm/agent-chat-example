import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { CommandError } from '../../src/helpers/run-command.helper.ts';
import { createRepositories } from '../../src/services/repositories.service.ts';

describe('repositories.service', () => {
  let root: string;
  let remote: string;
  let work: string;
  let repositories: ReturnType<typeof createRepositories>;
  const git = (at: string, ...args: string[]) =>
    execFileSync(
      'git',
      ['-C', at, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args],
      {
        encoding: 'utf8',
        stdio: 'pipe'
      }
    ).trim();
  const commit = (at: string, file: string) => {
    writeFileSync(path.join(at, file), file);
    git(at, 'add', '.');
    git(at, 'commit', '-qm', `feat: ${file}`);
  };

  /** A repository with a branch, in place of one on GitHub. */
  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'repositories-test-'));
    remote = path.join(root, 'remote.git');
    work = path.join(root, 'work');
    repositories = createRepositories(path.join(root, 'own'), () => remote);
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
    execFileSync('git', ['clone', '-q', remote, work], { stdio: 'pipe' });
    git(work, 'switch', '-qC', 'main');
    commit(work, 'one.txt');
    git(work, 'push', '-q', 'origin', 'main');
    git(work, 'switch', '-qc', 'feat/two');
    commit(work, 'two.txt');
    git(work, 'push', '-q', 'origin', 'feat/two');
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const base = () => path.join(root, 'base', 'app');
  const copyOn = async (branch: string, name = 'copy') => {
    const to = path.join(root, 'copies', name, 'app');
    await repositories.clone({ fullName: 'me/app', to: base() });
    await repositories.copy({ fullName: 'me/app', from: base(), to, branch });
    return to;
  };

  it('copies a repository on a branch that exists, ready to commit and to push to where it came from', async () => {
    const at = await copyOn('feat/two');

    expect(readFileSync(path.join(at, 'two.txt'), 'utf8')).toBe('two.txt');
    expect(await repositories.branchOf(at)).toBe('feat/two');
    expect(git(at, 'remote', 'get-url', 'origin')).toBe(remote);
    expect(execFileSync('git', ['-C', at, 'config', 'commit.gpgsign'], { encoding: 'utf8' }).trim()).toBe('false');
    git(at, 'switch', '-qc', 'feat/three');
    commit(at, 'three.txt');
    git(at, 'push', '-q', 'origin', 'HEAD');
    expect(git(remote, 'branch', '--list', 'feat/three')).toContain('feat/three');
  });

  it('brings a base clone up to date, also with a branch that is gone or was rewritten', async () => {
    await repositories.clone({ fullName: 'me/app', to: base() });
    commit(work, 'four.txt');
    git(work, 'commit', '-q', '--amend', '-m', 'feat: rewritten');
    git(work, 'push', '-qf', 'origin', 'HEAD:main');
    git(work, 'push', '-q', 'origin', ':feat/two');

    await repositories.update({ fullName: 'me/app', at: base() });

    expect(git(base(), 'log', '-1', '--format=%s', 'main')).toBe('feat: rewritten');
    expect(await repositories.hasBranch(base(), 'feat/two')).toBe(false);
    expect(await repositories.hasBranch(base(), 'main')).toBe(true);
    expect(await repositories.hasBranch(base(), 'mai')).toBe(false);
  });

  it('counts what would be lost: files not committed, and commits on any branch that were not pushed', async () => {
    const at = await copyOn('main');
    expect(await repositories.unsavedWork(at)).toEqual({ changedFiles: 0, unpushedCommits: 0 });

    git(at, 'switch', '-qc', 'feat/mine');
    commit(at, 'mine.txt');
    git(at, 'switch', '-q', 'main');
    writeFileSync(path.join(at, 'one.txt'), 'changed');
    writeFileSync(path.join(at, 'new.txt'), 'new');

    expect(await repositories.unsavedWork(at)).toEqual({ changedFiles: 2, unpushedCommits: 1 });
    git(at, 'push', '-q', 'origin', 'feat/mine');
    expect(await repositories.unsavedWork(at)).toEqual({ changedFiles: 2, unpushedCommits: 0 });
  });

  it.each([
    ['a file monitor', (at: string, program: string) => git(at, 'config', 'core.fsmonitor', program)],
    [
      'a filter',
      (at: string, program: string) => {
        git(at, 'config', 'filter.own.clean', program);
        writeFileSync(path.join(at, '.gitattributes'), '* filter=own');
      }
    ],
    [
      'a hook',
      (at: string, program: string) => {
        cpSync(program, path.join(at, '.git', 'hooks', 'post-index-change'));
      }
    ]
  ])('runs nothing an agent left in a copy, as %s, when it looks at it: that would be in no sandbox', async (_, plant) => {
    const at = await copyOn('main');
    const ran = path.join(root, 'ran');
    const program = path.join(root, 'program.sh');
    writeFileSync(program, `#!/bin/sh\ntouch '${ran}'\n`, { mode: 0o755 });
    plant(at, program);
    rmSync(ran, { force: true });
    writeFileSync(path.join(at, 'one.txt'), 'ONE.txt');

    expect(await repositories.branchOf(at)).toBe('main');
    expect((await repositories.unsavedWork(at)).changedFiles).toBeGreaterThan(0);

    expect(existsSync(ran)).toBe(false);
  });

  it('sees a change of the same length right after the copy was made', async () => {
    const at = await copyOn('main');
    const index = path.join(at, '.git', 'index');
    const file = path.join(at, 'one.txt');
    // As git keeps it: to the second, and with the index written in the same one.
    const now = new Date(Math.floor(Date.now() / 1000) * 1000);
    utimesSync(file, now, now);
    git(at, 'update-index', '--refresh');
    utimesSync(index, now, now);

    writeFileSync(file, 'ONE.txt');
    utimesSync(file, now, now);
    // Looked at in a later second, when only the time of the index tells that the file can have changed.
    await setTimeout(1100);

    expect((await repositories.unsavedWork(at)).changedFiles).toBe(1);
  });

  it('keeps copies apart: what is done to one, its settings and hooks, is in no other', async () => {
    const [one, two] = [await copyOn('main', 'one'), await copyOn('main', 'two')];

    writeFileSync(path.join(one, '.git', 'hooks', 'pre-commit'), 'exit 1');
    git(one, 'config', 'user.name', 'Somebody');

    expect(existsSync(path.join(two, '.git', 'hooks', 'pre-commit'))).toBe(false);
    expect(readFileSync(path.join(two, '.git', 'config'), 'utf8')).not.toContain('Somebody');
  });

  it('leaves nothing that looks finished when a clone fails', async () => {
    const missing = createRepositories(path.join(root, 'own'), () => path.join(root, 'nowhere.git'));

    await expect(missing.clone({ fullName: 'me/app', to: base() })).rejects.toThrow(CommandError);

    expect(existsSync(base())).toBe(false);
  });
});
