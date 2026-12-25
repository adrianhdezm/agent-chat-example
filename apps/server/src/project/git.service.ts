import { existsSync } from 'node:fs';
import { lstat, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import type { RepositoryDiff } from '@cortex/protocol';

import { ConflictError } from '../platform/errors/conflict.error.ts';
import { copyWithTimes } from '../platform/lib/copy-with-times.ts';
import { runCommand } from '../platform/lib/run-command.ts';
import {
  filesToCommit,
  filesToRead,
  pathsOf,
  readCommits,
  readHunks,
  readListedFiles,
  readNewFiles,
  readSizes
} from './helpers/git-diff.helper.ts';
import { failureOf } from './helpers/git-failure.helper.ts';
import {
  COMMAND_TIMEOUT_MS,
  COMPARING_SETTINGS,
  DIFF_COMMAND,
  FILES_SENT,
  GIT_MISSING_MESSAGE,
  LOG_COMMAND,
  MESSAGES_COMMAND,
  NEW_FILES_COMMAND,
  TOO_LONG_MESSAGE,
  UNATTENDED_VARIABLES,
  UNFINISHED_WORK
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

/** What to commit in a worktree: on which branch it has to be, the message, and the files or folders, when it is not all that is changed. */
export interface NewCommit {
  readonly folder: string;
  readonly branch: string;
  readonly message: string;
  readonly files?: readonly string[] | undefined;
}

/** A commit that was made, and how many files it changed. */
export interface MadeCommit {
  readonly id: string;
  readonly fileCount: number;
}

interface GitOptions {
  readonly signal?: AbortSignal | undefined;
  /** The file that has what git knows of the files, when it is not to be the repository's own. */
  readonly index?: string;
  /** What git reads. */
  readonly input?: string | undefined;
}

/** Runs git with what it is told, and what it is to read, and gives what it wrote. */
type RunGit = (args: readonly string[], input?: string) => Promise<string>;

/** What is in a worktree that is not in a commit. */
export type WorktreeChanges = Omit<RepositoryDiff, 'name' | 'pullRequest' | 'error'>;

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
    const known = await this.#knownWorktree(root, folder);
    // An index of its own, as the files git does not know yet are put in it.
    const index = path.join(known, `cortex-${crypto.randomUUID()}`);
    const newFiles = `${index}-new`;
    const git = this.#gitIn(known, folder, index);
    try {
      await copyWithTimes(path.join(known, 'index'), index);
      await this.#addNewFiles(git, newFiles);
      const compared = await this.#compare(folder, commit ?? 'HEAD', git);
      const log = commit === null ? '' : await git([...LOG_COMMAND, `${commit}..HEAD`]);
      const commits = readCommits(log);
      const uncommitted = commits.length === 0 ? null : await git([...DIFF_COMMAND, '--name-only', '-z', 'HEAD']);
      const uncommittedCount = uncommitted === null ? compared.fileCount : uncommitted.split('\0').filter((file) => file !== '').length;
      return { ...compared, commits, uncommittedCount };
    } finally {
      await rm(index, { force: true });
      await rm(newFiles, { force: true });
    }
  }

  /**
   * Commits what is changed in a worktree, as the user: git takes the name from their settings. As `changesIn` does, it goes by what the
   * repository of the user's knows of the worktree, and looks into no repository within the folder. Nothing asks for a signature,
   * as nobody is there to unlock a key. Throws `ConflictError`, which says why, when it cannot; then nothing is changed.
   */
  async commit(root: string, { folder, branch, message, files }: NewCommit): Promise<MadeCommit> {
    const known = await this.#knownWorktree(root, folder);
    if (UNFINISHED_WORK.some((name) => existsSync(path.join(known, name)))) {
      throw new ConflictError('A merge or a rebase is not finished in it');
    }
    const index = await this.#lockIndex(known);
    try {
      const git = this.#gitIn(known, folder, index);
      const head = await git(['rev-parse', '--symbolic-full-name', 'HEAD']);
      if (head.trimEnd() !== `refs/heads/${branch}`) {
        throw new ConflictError(`It is no longer on its branch, ${branch}`);
      }
      const made = await this.#commitWith(git, message, files);
      await rename(index, path.join(known, 'index'));
      return made;
    } catch (err) {
      await rm(index, { force: true });
      throw err;
    }
  }

  /** The last commit on a branch of the repository's own. */
  lastCommit(root: string, branch: string): Promise<string> {
    return this.#git(root, ['rev-parse', '--verify', `refs/heads/${branch}^{commit}`]);
  }

  /** How many commits there are up to one, from another on, or from the one that is checked out when that is not known. */
  async countCommits(root: string, from: string | null, to: string): Promise<number> {
    const written = await this.#git(root, ['rev-list', '--count', '--first-parent', `${from ?? 'HEAD'}..${to}`]);
    return Number(written);
  }

  /** What the commits up to one say, from another on, the first one first. */
  async messagesOf(root: string, from: string | null, to: string): Promise<string[]> {
    const written = await this.#git(root, [...MESSAGES_COMMAND, `${from ?? 'HEAD'}..${to}`]);
    return written.split('\0').filter((message) => message !== '');
  }

  /**
   * Pushes a branch up to a commit to the remote new work starts from, and nothing else: no tag, no submodule, and never over what is there and
   * not in it.
   */
  async push(root: string, { branch, commit }: Pick<NewWorktree, 'branch' | 'commit'>): Promise<void> {
    const remote = await this.#remoteOf(root);
    if (remote === undefined) {
      throw new ConflictError('It has no remote');
    }
    const onlyThis = ['--no-follow-tags', '--recurse-submodules=no', '--no-signed', '--no-verify'];
    await this.#git(root, ['push', ...onlyThis, remote, `${commit}:refs/heads/${branch}`]);
  }

  /** Copies the index of a worktree to where git itself would write the next one, so that no other git changes it meanwhile. */
  async #lockIndex(known: string): Promise<string> {
    const index = path.join(known, 'index.lock');
    try {
      await copyWithTimes(path.join(known, 'index'), index);
      return index;
    } catch (err) {
      if (err instanceof Error && 'code' in err && err.code === 'EEXIST') {
        throw new ConflictError(`Another git is at work in it. If there is none, delete ${index}`);
      }
      throw err;
    }
  }

  /** Commits onto the branch the worktree is on, and leaves the index as the new commit is. */
  async #commitWith(git: RunGit, message: string, files?: readonly string[]): Promise<MadeCommit> {
    const last = await git(['rev-parse', '--verify', 'HEAD^{commit}']);
    const parent = last.trimEnd();
    // What someone staged is staged no longer, and still in the files.
    await git(['read-tree', '--reset', parent]);
    const fileCount = await this.#stage(git, files);
    const tree = await git(['write-tree']);
    const written = await git(['-c', 'i18n.commitEncoding=UTF-8', 'commit-tree', tree.trimEnd(), '-p', parent, '-F', '-'], `${message}\n`);
    const id = written.trimEnd();
    // Only from where it was: a commit someone made meanwhile is not lost.
    await git(['update-ref', '-m', 'commit: by Cortex', 'HEAD', id, parent]);
    return { id, fileCount };
  }

  /** Has an index that is as the last commit take what is changed, all of it or the files and folders that are named, and says how many files. */
  async #stage(git: RunGit, named?: readonly string[]): Promise<number> {
    const comparison = await git(['diff', '--name-status', '--no-renames', '--ignore-submodules=all', '-z']);
    const untracked = await git(NEW_FILES_COMMAND);
    const { gone, there } = filesToCommit({ comparison, untracked, named });
    if (gone.length + there.length === 0) {
      throw new ConflictError('Nothing is changed in it');
    }
    // First, as a folder can have come in place of a file. Neither is `git add`, which would look into what is a repository by now.
    await git(['update-index', '--force-remove', '-z', '--stdin'], gone.join('\0'));
    await git(['update-index', '--add', '--remove', '--replace', '-z', '--stdin'], there.join('\0'));
    return gone.length + there.length;
  }

  /** Git in a worktree: with what its repository knows of it, never with the `.git` in the folder, and with an index of its own. */
  #gitIn(known: string, folder: string, index: string): RunGit {
    const place = ['--literal-pathspecs', `--git-dir=${known}`, `--work-tree=${folder}`];
    return (args, input) => this.#run(folder, [...place, ...COMPARING_SETTINGS, ...args], { index, input });
  }

  /**
   * Has the index know the files that are new, by a list of them in the file `list`. `git add .` would read the settings of a repository
   * within the folder, and add nothing when it cannot.
   */
  async #addNewFiles(git: RunGit, list: string, triesLeft = 3): Promise<void> {
    const written = await git(NEW_FILES_COMMAND);
    const files = readNewFiles(written);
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
  async #compare(folder: string, commit: string, git: RunGit): Promise<Omit<WorktreeChanges, 'commits' | 'uncommittedCount'>> {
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
    // One that is a link by now would lead git to other files.
    const isThere = await lstat(folder).then(
      (stats) => stats.isDirectory(),
      () => false
    );
    if (!isThere) {
      throw new ConflictError('Its folder is gone');
    }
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

  async #run(folder: string, args: readonly string[], { signal, index, input }: GitOptions = {}): Promise<string> {
    const timeout = AbortSignal.timeout(COMMAND_TIMEOUT_MS);
    try {
      const { exitCode, stdout, stderr } = await runCommand('git', [...this.#settings, '-C', folder, ...args], {
        env: { ...process.env, ...UNATTENDED_VARIABLES, ...(index === undefined ? {} : { GIT_INDEX_FILE: index }) },
        input,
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
