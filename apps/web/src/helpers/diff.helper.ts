import type { ChangedFile, RepositoryDiff } from '@cortex/protocol';

import { formatNumber } from '~/i18n/format';
import { t } from '~/i18n/i18n';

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
    return `${formatNumber(bytes)} B`;
  }
  const [value, unit] = bytes < 1_000_000 ? [bytes / 1000, 'KB'] : [bytes / 1_000_000, 'MB'];
  return `${formatNumber(value, value < 10 ? { minimumFractionDigits: 1, maximumFractionDigits: 1 } : { maximumFractionDigits: 0 })} ${unit}`;
}

/** What stands in place of the lines of a file that has none to show. */
export function withoutLines({ additions, deletions, size, change }: ChangedFile): string {
  if (size) {
    const sizes = [size.before, size.after].filter((bytes) => bytes !== null).map(formatBytes);
    return t('changes.notByLine', { sizes: sizes.join(' → ') });
  }
  if (additions + deletions > 0) {
    return t('changes.tooLong');
  }
  return change === 'added' || change === 'deleted' ? t('changes.emptyFile') : t('changes.noLines');
}
