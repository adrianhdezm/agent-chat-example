import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { splitRepositoryName } from '@cortex/protocol';

import { type RunOptions, runCommand } from '../helpers/run-command.helper.ts';
import type { Repositories } from '../models/repositories.model.ts';

const GH_LOGIN = '!gh auth git-credential';

/** The setting that says where git gets the login for the host of a repository, and for no other. */
function helperKeyOf(fullName: string): string {
  return `credential.https://${splitRepositoryName(fullName).host}.helper`;
}

/** Git asks `gh` for the login, whatever else the machine has set up: the empty one comes first, and forgets the others. */
function withGhLogin(fullName: string): string[] {
  const key = helperKeyOf(fullName);
  return ['-c', `${key}=`, '-c', `${key}=${GH_LOGIN}`];
}

function addressOnGitHub(fullName: string): string {
  const { host, path } = splitRepositoryName(fullName);
  return `https://${host}/${path}.git`;
}

/** For what goes over the network. */
const SLOW_MS = 10 * 60_000;

function linesOf(output: string): string[] {
  return output.split('\n').filter((line) => line !== '');
}

/** What says which branch a copy is on, which commits its branches have, and what is in its index. The last two can be missing. */
const READ_FROM_COPY = ['HEAD', 'refs', 'packed-refs', 'index'];

/**
 * Looks at a copy through a git folder made for it in `ownFolder`, not the copy's own: an agent can write in that, and git runs the
 * programs its settings and hooks name. Here they would run in no sandbox.
 */
async function readCopy<T>(ownFolder: string, at: string, read: (git: (...args: string[]) => Promise<string>) => Promise<T>): Promise<T> {
  await mkdir(ownFolder, { recursive: true });
  const gitFolder = await mkdtemp(path.join(ownFolder, '.reading-'));
  try {
    const own = path.join(at, '.git');
    const there = READ_FROM_COPY.filter((name) => existsSync(path.join(own, name)));
    // With the time of the index, git knows which files can have changed right after it was written, and looks into them.
    const options = { recursive: true, preserveTimestamps: true };
    await Promise.all(there.map((name) => cp(path.join(own, name), path.join(gitFolder, name), options)));
    await writeFile(path.join(gitFolder, 'config'), '[core]\n\trepositoryformatversion = 0\n\tbare = false\n');
    const variables = { GIT_DIR: gitFolder, GIT_WORK_TREE: at, GIT_OBJECT_DIRECTORY: path.join(own, 'objects') };
    return await read((...args) => runCommand('git', ['-C', at, ...args], { variables }));
  } finally {
    await rm(gitFolder, { recursive: true, force: true });
  }
}

/**
 * Repositories through `git`. HTTPS, as SSH does not get out of the agents' sandboxes. `ownFolder` is one no agent can write in, and
 * `addressOf` is another place for tests.
 */
export function createRepositories(ownFolder: string, addressOf: (fullName: string) => string = addressOnGitHub): Repositories {
  const git = (args: readonly string[], options?: RunOptions): Promise<string> => runCommand('git', args, options);

  return {
    async clone({ fullName, to, signal }) {
      if (existsSync(to)) {
        return;
      }
      // Renamed once it is whole, so that a server that stops halfway leaves nothing that looks finished.
      const partial = path.join(path.dirname(to), `.${path.basename(to)}.partial`);
      await rm(partial, { recursive: true, force: true });
      await mkdir(path.dirname(to), { recursive: true });
      // Bare: its branches are GitHub's, and so are those of a clone made from it.
      await git([...withGhLogin(fullName), 'clone', '--quiet', '--bare', '--', addressOf(fullName), partial], {
        signal,
        timeoutMs: SLOW_MS
      });
      await rename(partial, to);
    },
    async update({ fullName, at, signal }) {
      const args = ['-C', at, ...withGhLogin(fullName), 'fetch', '--quiet', '--prune', 'origin', '+refs/heads/*:refs/heads/*'];
      await git(args, { signal, timeoutMs: SLOW_MS });
    },
    async hasBranch(at, branch) {
      const found = await git(['-C', at, 'for-each-ref', '--format=%(refname)', `refs/heads/${branch}`]);
      return linesOf(found).includes(`refs/heads/${branch}`);
    },
    async copy({ fullName, from, to, branch, signal }) {
      await mkdir(path.dirname(to), { recursive: true });
      // No hard links: an agent could change a file that other copies share.
      await git(['clone', '--quiet', '--no-hardlinks', '--branch', branch, '--', from, to], { signal, timeoutMs: SLOW_MS });
      const set = (...args: string[]): Promise<string> => git(['-C', to, 'config', ...args]);
      await git(['-C', to, 'remote', 'set-url', 'origin', addressOf(fullName)]);
      await set(helperKeyOf(fullName), '');
      await set('--add', helperKeyOf(fullName), GH_LOGIN);
      // Nobody can type the passphrase of a key.
      await set('commit.gpgsign', 'false');
      await set('tag.gpgsign', 'false');
    },
    async branchOf(at) {
      const branch = await readCopy(ownFolder, at, (read) => read('branch', '--show-current'));
      return branch.trim() || null;
    },
    unsavedWork: (at) =>
      readCopy(ownFolder, at, async (read) => {
        // A repository within it has settings of its own, which `git status` would use.
        const changed = await read('status', '--porcelain', '--ignore-submodules=all');
        const commits = await read('rev-list', '--branches', 'HEAD', '--not', '--remotes');
        return { changedFiles: linesOf(changed).length, unpushedCommits: linesOf(commits).length };
      })
  };
}
