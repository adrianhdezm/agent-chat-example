import { copyFile, lstat, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import type { RepositoryDiff } from '@cortex/protocol';

import { ConflictError } from '../platform/errors/conflict.error.ts';
import { runCommand } from '../platform/lib/run-command.ts';
import { filesToRead, pathsOf, readHunks, readListedFiles, readSizes } from './helpers/git-diff.helper.ts';
import { failureOf } from './helpers/git-failure.helper.ts';
import {
  COMMAND_TIMEOUT_MS,
  COMPARING_SETTINGS,
  DIFF_COMMAND,
  FILES_SENT,
  GIT_MISSING_MESSAGE,
  TOO_LONG_MESSAGE,
  UNATTENDED_VARIABLES
} from './project.constants.ts';

/** Where a repository is on this machine: the top of its files, and the folder git keeps it in, which a worktree of it shares. */
export interface GitFolders {
  readonly root: string;
  readonly gitFolder: string;
}

/** What new work in a repository starts from. */
export interface StartingPoint {
  readonly branch: string;
  readonly commit: string;
}

/** A worktree to add: its folder, its own branch, and the commit it starts at. */
export interface NewWorktree {
  readonly folder: string;
  readonly branch: string;
  readonly commit: string;
}

/** A worktree to compare with a commit: its folder, and the commit, which is the one it is on when that is not known. */
export interface ComparedWorktree {
  readonly folder: string;
  readonly commit: string | null;
}

interface GitOptions {
  readonly signal?: AbortSignal | undefined;
  /** The file that has what git knows of the files, when it is not to be the repository's own. */
  readonly index?: string;
}

/** Runs git with what it is told, and gives what it wrote. */
type RunGit = (args: readonly string[]) => Promise<string>;

/** What is in a worktree that is not in a commit. */
export type WorktreeChanges = Omit<RepositoryDiff, 'name' | 'error'>;

/**
 * Git on this machine, in the repositories of the user's. It never takes a repository it finds in the folder of a thread: an agent can
 * write the settings of one there, which name programs to run. What fails throws a `ConflictError` that says why.
 */
export class GitService {
  readonly #settings: readonly string[];

  /** `gh` is the GitHub CLI that git asks for the login of GitHub, as tests name another. */
  constructor(gh = 'gh') {
    this.#settings = [
      // As `gh auth setup-git` has it: the empty one drops the other ways to log in there, whose login may be another.
      ['credential.https://github.com.helper', ''],
      ['credential.https://github.com.helper', `!'${gh}' auth git-credential`],
      // The hooks are for the user's own work in the repository.
      ['core.hooksPath', '/dev/null'],
      // A connection that went dead ends after a minute.
      ['http.lowSpeedLimit', '1000'],
      ['http.lowSpeedTime', '60']
    ].flatMap(([name, value]) => ['-c', `${String(name)}=${String(value)}`]);
  }

  async foldersOf(folder: string): Promise<GitFolders> {
    const args = ['rev-parse', '--path-format=absolute', '--show-toplevel', '--git-common-dir'];
    const written = await this.#git(folder, args).catch((err: unknown) => {
      // Git does not say which folder.
      if (err instanceof ConflictError && err.message.startsWith('not a git repository')) {
        throw new ConflictError(`${folder} is not a git repository. Choose a folder that is one.`);
      }
      throw err;
    });
    const [root = '', gitFolder = ''] = written.split('\n');
    return { root, gitFolder };
  }

  /** The address of the remote new work starts from, as the user gave it; `null` for a repository that has none. */
  async remoteUrl(root: string): Promise<string | null> {
    const remote = await this.#remoteOf(root);
    return remote === undefined ? null : this.#git(root, ['config', '--get', `remote.${remote}.url`]);
  }

  /** The branch new work starts from: the default one of its remote, which is asked for it, or the one checked out when it has none. */
  async startingBranch(root: string, signal?: AbortSignal): Promise<string> {
    const remote = await this.#remoteOf(root);
    return remote === undefined ? this.#checkedOutBranch(root) : this.#defaultBranch(root, remote, signal);
  }

  /**
   * Where that branch is by now, fetched from the remote. Of the repository only `<remote>/<branch>` changes, as with any fetch: no
   * branch of its own, and no file.
   */
  async fetchStart(root: string, signal: AbortSignal): Promise<StartingPoint> {
    const remote = await this.#remoteOf(root);
    if (remote === undefined) {
      const branch = await this.#checkedOutBranch(root);
      return { branch, commit: await this.#git(root, ['rev-parse', '--verify', 'HEAD^{commit}'], { signal }) };
    }
    const branch = await this.#defaultBranch(root, remote, signal);
    const tracking = `refs/remotes/${remote}/${branch}`;
    // Of the user's settings none is to add to it: one can have a fetch write their own branches (`refmap`), or fetch submodules too.
    // `FETCH_HEAD` stays that of a fetch of their own.
    const onlyThis = ['--no-tags', '--no-write-fetch-head', '--no-recurse-submodules', '--refmap='];
    await this.#git(root, ['fetch', ...onlyThis, remote, `+refs/heads/${branch}:${tracking}`], { signal });
    return { branch, commit: await this.#git(root, ['rev-parse', '--verify', `${tracking}^{commit}`], { signal }) };
  }

  async addWorktree(root: string, { folder, branch, commit }: NewWorktree, signal: AbortSignal): Promise<void> {
    await this.#git(root, ['worktree', 'add', '--no-track', '-b', branch, folder, commit], { signal });
  }

  /**
   * Has the repository forget a worktree, whose folder must be gone, and deletes its branch, unless
   * another worktree is on it. Either may be gone already. Only that one:
   * a `prune` would also drop those of the user's on a disk that is not there now.
   */
  async forgetWorktree(root: string, { folder, branch }: Pick<NewWorktree, 'folder' | 'branch'>): Promise<void> {
    const listed = await this.#git(root, ['worktree', 'list', '--porcelain']);
    if (listed.split('\n').includes(`worktree ${folder}`)) {
      await this.#git(root, ['worktree', 'remove', '--force', '--force', folder]);
    }
    const left = await this.#git(root, ['worktree', 'list', '--porcelain']);
    if (left.split('\n').includes(`branch refs/heads/${branch}`)) {
      return;
    }
    const branches = await this.#git(root, ['branch', '--list', '--format=%(refname:short)', branch]);
    if (branches === branch) {
      await this.#git(root, ['branch', '-D', branch]);
    }
  }

  /**
   * What the files of a worktree have that the commit has not, with those git does not know yet and without those it ignores. It is read
   * with what the repository of the user's knows of the worktree, never with the `.git` in the folder, and changes neither. A repository
   * within the folder is not looked into.
   */
  async changesIn(root: string, { folder, commit }: ComparedWorktree): Promise<WorktreeChanges> {
    // One that is a link by now would lead git to other files.
    const isThere = await lstat(folder).then(
      (stats) => stats.isDirectory(),
      () => false
    );
    if (!isThere) {
      throw new ConflictError('Its folder is gone');
    }
    const known = await this.#knownWorktree(root, folder);
    // An index of its own, as the files git does not know yet are put in it.
    const index = path.join(known, `cortex-${crypto.randomUUID()}`);
    const newFiles = `${index}-new`;
    const place = ['--literal-pathspecs', `--git-dir=${known}`, `--work-tree=${folder}`];
    const git: RunGit = (args) => this.#run(folder, [...place, ...COMPARING_SETTINGS, ...args], { index });
    try {
      await copyFile(path.join(known, 'index'), index);
      await this.#addNewFiles(git, newFiles);
      return await this.#compare(folder, commit ?? 'HEAD', git);
    } finally {
      await rm(index, { force: true });
      await rm(newFiles, { force: true });
    }
  }

  /**
   * Has the index know the files that are new, by a list of them in the file `list`. `git add .` would read the settings of a repository
   * within the folder, and add nothing when it cannot.
   */
  async #addNewFiles(git: RunGit, list: string, triesLeft = 3): Promise<void> {
    const written = await git(['ls-files', '--others', '--exclude-standard', '-z']);
    // One that ends in a slash is a repository.
    const files = written.split('\0').filter((file) => file !== '' && !file.endsWith('/'));
    if (files.length === 0) {
      return;
    }
    await writeFile(list, files.join('\0'));
    try {
      await git(['add', '--intent-to-add', `--pathspec-from-file=${list}`, '--pathspec-file-nul']);
    } catch (err) {
      // It adds none when one is gone since, as an agent at work may have taken it away.
      if (triesLeft <= 1) {
        throw err;
      }
      await this.#addNewFiles(git, list, triesLeft - 1);
    }
  }

  /** Compares a folder with a commit, with the git it is given, whose index becomes one that has every file. */
  async #compare(folder: string, commit: string, git: RunGit): Promise<WorktreeChanges> {
    const listing = await git([...DIFF_COMMAND, '--raw', '--numstat', '-z', commit]);
    const listed = readListedFiles(listing);
    const files = listed.slice(0, FILES_SENT);
    const read = filesToRead(files);
    const patch = read.length === 0 ? '' : await git([...DIFF_COMMAND, '--raw', '--patch', '-z', commit, '--', ...pathsOf(read)]);
    const hunksOf = readHunks(patch);
    const binary = files.filter(({ isBinary }) => isBinary);
    const tree = binary.length === 0 ? '' : await git(['ls-tree', '-r', '-l', '-z', commit, '--', ...pathsOf(binary)]);
    const sizeOf = readSizes(tree);
    // An agent at work can have taken it away since.
    const sizeNow = (file: string): Promise<number | null> =>
      lstat(path.join(folder, file)).then(
        ({ size }) => size,
        () => null
      );
    return {
      files: await Promise.all(
        files.map(async ({ path: file, previousPath, change, additions, deletions, isBinary }) => {
          const size = isBinary ? { before: sizeOf.get(previousPath ?? file) ?? null, after: await sizeNow(file) } : null;
          return { path: file, previousPath, change, additions, deletions, hunks: hunksOf.get(file) ?? null, size };
        })
      ),
      fileCount: listed.length,
      additions: listed.reduce((sum, { additions }) => sum + additions, 0),
      deletions: listed.reduce((sum, { deletions }) => sum + deletions, 0)
    };
  }

  /** Where a repository keeps what it knows of a worktree: in a folder of the repository's, which has the worktree's place in a file. */
  async #knownWorktree(root: string, folder: string): Promise<string> {
    const { gitFolder } = await this.foldersOf(root);
    const all = path.join(gitFolder, 'worktrees');
    const names = await readdir(all).catch(() => []);
    for (const name of names) {
      const place = await readFile(path.join(all, name, 'gitdir'), 'utf8').catch(() => '');
      if (place.trimEnd() === path.join(folder, '.git')) {
        return path.join(all, name);
      }
    }
    throw new ConflictError('Its repository no longer knows of it');
  }

  async #remoteOf(root: string): Promise<string | undefined> {
    const written = await this.#git(root, ['remote']);
    const remotes = written.split('\n').filter((name) => name !== '');
    return remotes.includes('origin') ? 'origin' : remotes[0];
  }

  async #checkedOutBranch(root: string): Promise<string> {
    const anyBranch = await this.#git(root, ['for-each-ref', '--count=1']);
    if (anyBranch === '') {
      throw new ConflictError('It has no commits yet');
    }
    return this.#git(root, ['rev-parse', '--abbrev-ref', 'HEAD']);
  }

  async #defaultBranch(root: string, remote: string, signal?: AbortSignal): Promise<string> {
    const written = await this.#git(root, ['ls-remote', '--symref', remote, 'HEAD'], { signal });
    const branch = /^ref: refs\/heads\/(\S+)\tHEAD$/m.exec(written)?.[1];
    if (branch === undefined) {
      throw new ConflictError(`${remote} has no commits yet, or no default branch`);
    }
    return branch;
  }

  /** What git wrote, without the line break at its end. */
  async #git(root: string, args: readonly string[], options?: GitOptions): Promise<string> {
    const written = await this.#run(root, args, options);
    return written.trimEnd();
  }

  async #run(folder: string, args: readonly string[], { signal, index }: GitOptions = {}): Promise<string> {
    const timeout = AbortSignal.timeout(COMMAND_TIMEOUT_MS);
    try {
      const { exitCode, stdout, stderr } = await runCommand('git', [...this.#settings, '-C', folder, ...args], {
        env: { ...process.env, ...UNATTENDED_VARIABLES, ...(index === undefined ? {} : { GIT_INDEX_FILE: index }) },
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout
      });
      if (exitCode !== 0) {
        throw new ConflictError(failureOf(stderr));
      }
      return stdout;
    } catch (err) {
      if (err instanceof Error && 'code' in err && err.code === 'ENOENT') {
        throw new ConflictError(GIT_MISSING_MESSAGE);
      }
      if (err instanceof Error && err.name === 'TimeoutError') {
        throw new ConflictError(TOO_LONG_MESSAGE);
      }
      throw err;
    }
  }
}
