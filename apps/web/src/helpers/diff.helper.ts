import type { ChangedFile, PullRequest, RepositoryDiff } from '@cortex/protocol';

/** How many lines of diffs are drawn before anyone asks: more take a while. */
const LINES_OPEN_AT_FIRST = 1500;

export type DiffCounts = Pick<RepositoryDiff, 'fileCount' | 'additions' | 'deletions'>;

/** What was changed in all the repositories together. */
export function totalOf(diffs: readonly DiffCounts[]): DiffCounts {
  return {
    fileCount: diffs.reduce((sum, { fileCount }) => sum + fileCount, 0),
    additions: diffs.reduce((sum, { additions }) => sum + additions, 0),
    deletions: diffs.reduce((sum, { deletions }) => sum + deletions, 0)
  };
}

export function formatFileCount(count: number): string {
  return count === 1 ? '1 file' : `${count.toLocaleString('en')} files`;
}

/** The paths of the files whose diff is open at first: those from the first on that take no long time to draw together. */
export function openAtFirst(files: readonly ChangedFile[]): ReadonlySet<string> {
  let left = LINES_OPEN_AT_FIRST;
  const open = files.filter(({ additions, deletions, hunks }) => {
    left -= hunks === null ? 0 : additions + deletions;
    return left >= 0;
  });
  return new Set(open.map(({ path }) => path));
}

/** A number of bytes as one reads it, such as `120 KB`. */
export function formatBytes(bytes: number): string {
  if (bytes < 1000) {
    return `${String(bytes)} B`;
  }
  const [value, unit] = bytes < 1_000_000 ? [bytes / 1000, 'KB'] : [bytes / 1_000_000, 'MB'];
  return `${value < 10 ? value.toFixed(1) : String(Math.round(value))} ${unit}`;
}

/** What stands in place of the lines of a file that has none to show. */
export function withoutLines({ additions, deletions, size, change }: ChangedFile): string {
  if (size) {
    const sizes = [size.before, size.after].filter((bytes) => bytes !== null).map(formatBytes);
    return `Not shown line by line: ${sizes.join(' → ')}`;
  }
  if (additions + deletions > 0) {
    return 'Too long to show here';
  }
  return change === 'added' || change === 'deleted' ? 'Empty file' : 'No lines changed';
}

/** A pull request with the name of its repository. */
export interface RepositoryPullRequest extends PullRequest {
  readonly repository: string;
}

/** Those of a thread, by repository. */
export function pullRequestsOf(diffs: readonly RepositoryDiff[]): RepositoryPullRequest[] {
  return diffs.flatMap(({ name, pullRequest }) => (pullRequest === null ? [] : [{ ...pullRequest, repository: name }]));
}
