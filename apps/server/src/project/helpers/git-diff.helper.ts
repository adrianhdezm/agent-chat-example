import type { ChangedFile, Commit, FileChange } from '@cortex/protocol';

import { ConflictError } from '../../platform/errors/conflict.error.ts';
import { FILES_SENT, FILE_CHARACTERS_SENT, FILE_LINES_SENT, LINES_SENT } from '../project.constants.ts';

/** A file as `git diff --raw --numstat -z` lists it. */
export interface ListedFile extends Pick<ChangedFile, 'path' | 'previousPath' | 'change' | 'additions' | 'deletions'> {
  /** Whether git has no lines of it: it is not text, or bigger than git was told to look into. */
  readonly isBinary: boolean;
  /** Whether it is another kind of file by now, as a link: git writes that as two diffs, of the one that went and the one that came. */
  readonly isOtherKind: boolean;
}

/**
 * What `git diff --raw -z` lists, with the lines that `--numstat` counts when that was asked for too. A record starts with a colon and
 * its last field is the letter of what happened; one or two paths follow it.
 */
export function readListedFiles(output: string): ListedFile[] {
  const fields = output.split('\0');
  const files: Omit<ListedFile, 'additions' | 'deletions' | 'isBinary'>[] = [];
  let at = 0;
  while (fields[at]?.startsWith(':') === true) {
    const letter = /([A-Z])\d*$/.exec(fields[at] ?? '')?.[1] ?? '';
    const changes: Record<string, FileChange> = { A: 'added', D: 'deleted', R: 'renamed' };
    const isRenamed = letter === 'R';
    const first = fields[at + 1] ?? '';
    const path = isRenamed ? (fields[at + 2] ?? '') : first;
    files.push({ path, previousPath: isRenamed ? first : null, change: changes[letter] ?? 'modified', isOtherKind: letter === 'T' });
    at += isRenamed ? 3 : 2;
  }
  return files.map((file) => {
    // `<added>\t<deleted>\t<path>`, or with no path and then both as fields of their own; `-` where there are no lines.
    const [added, deleted] = (fields[at] ?? '').split('\t');
    at += file.previousPath === null ? 1 : 3;
    return { ...file, additions: Number(added) || 0, deletions: Number(deleted) || 0, isBinary: added === '-' };
  });
}

/** Those whose lines are sent: from the first on, as many as a client can show, and none that is very long by itself. */
export function filesToRead(files: readonly ListedFile[]): ListedFile[] {
  let left = LINES_SENT;
  return files.slice(0, FILES_SENT).filter(({ additions, deletions }) => {
    const lines = additions + deletions;
    if (lines === 0 || lines > FILE_LINES_SENT || lines > left) {
      return false;
    }
    left -= lines;
    return true;
  });
}

/** Where they are, and were, as git is told which to look at. */
export function pathsOf(files: readonly ListedFile[]): string[] {
  return files.flatMap(({ path, previousPath }) => (previousPath === null ? [path] : [previousPath, path]));
}

/** The hunks of each file of `git diff --raw --patch -z`, by its path: first the list, then a diff of each in the same order. */
export function readHunks(output: string): Map<string, string> {
  const start = output.indexOf('\0\0');
  if (start === -1) {
    return new Map();
  }
  // A line of a file starts with a space, a plus or a minus, so nothing in one looks like the start of a diff.
  const diffs = output.slice(start + 2).split(/^(?=diff --git )/m);
  const hunks = new Map<string, string>();
  const listed = readListedFiles(output.slice(0, start + 1));
  for (const { path, isOtherKind } of listed) {
    const own = diffs.splice(0, isOtherKind ? 2 : 1);
    const text = own.map((diff) => /^@@ .*/ms.exec(diff)?.[0] ?? '').join('');
    if (text !== '' && text.length <= FILE_CHARACTERS_SENT) {
      hunks.set(path, text);
    }
  }
  return hunks;
}

/** The bytes of each file, by its path, that `git ls-tree -l -z` lists. */
export function readSizes(output: string): Map<string, number> {
  // `<mode> <type> <id> <bytes>\t<path>`
  const listed = output.split('\0').flatMap((line) => {
    const [, size, path] = /^\S+ \S+ \S+ +(\d+)\t(.+)$/s.exec(line) ?? [];
    return size === undefined || path === undefined ? [] : [[path, Number(size)] as const];
  });
  return new Map(listed);
}

/** The files `NEW_FILES_COMMAND` lists, without the repositories. */
export function readNewFiles(output: string): string[] {
  return output.split('\0').filter((file) => file !== '' && !file.endsWith('/'));
}

/** The commits `LOG_COMMAND` lists. */
export function readCommits(output: string): Commit[] {
  const fields = output.split('\0');
  return fields.flatMap((id, index) => (index % 2 === 0 && id !== '' ? [{ id, subject: fields[index + 1] ?? '' }] : []));
}

/** What git says is changed: `git diff --name-status --no-renames -z`, and the new files. `named` has the files and folders that count. */
export interface ChangesToCommit {
  readonly comparison: string;
  readonly untracked: string;
  readonly named?: readonly string[] | undefined;
}

/** The files to commit, those that are gone apart. Throws `ConflictError` for a name nothing is changed at, which can be a typing error. */
export function filesToCommit({ comparison, untracked, named }: ChangesToCommit): { readonly gone: string[]; readonly there: string[] } {
  // `<letter>`, then `<path>`.
  const fields = comparison.split('\0');
  const listed = fields.flatMap((letter, index) => (index % 2 === 0 && letter !== '' ? [{ letter, file: fields[index + 1] ?? '' }] : []));
  const isGone = new Set(listed.flatMap(({ letter, file }) => (letter === 'D' ? [file] : [])));
  const changed = [...listed.map(({ file }) => file), ...readNewFiles(untracked)];
  const places = named?.map((name) => ({ name, place: name.replace(/^(?:\.\/)+/, '').replace(/\/+$/, '') }));
  const isAt = (file: string, place: string): boolean => place === '.' || file === place || file.startsWith(`${place}/`);
  const missed = places?.find(({ place }) => !changed.some((file) => isAt(file, place)));
  if (missed) {
    throw new ConflictError(`Nothing is changed at ${missed.name}`);
  }
  const chosen = changed.filter((file) => places?.some(({ place }) => isAt(file, place)) ?? true);
  return { gone: chosen.filter((file) => isGone.has(file)), there: chosen.filter((file) => !isGone.has(file)) };
}
