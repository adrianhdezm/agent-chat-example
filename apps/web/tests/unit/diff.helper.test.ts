import { describe, expect, it } from 'vitest';

import { formatBytes, openAtFirst, totalOf, withoutLines } from '~/helpers/diff.helper';

import { changedFileOf, repositoryDiffOf } from '../utils/stub-api';

describe('diff.helper', () => {
  it('adds up the repositories', () => {
    const api = repositoryDiffOf('api', [changedFileOf('a.ts'), changedFileOf('b.ts')]);

    expect(totalOf([api, repositoryDiffOf('web', [changedFileOf('c.ts', { deletions: 0 })])])).toEqual({
      fileCount: 3,
      additions: 3,
      deletions: 2
    });
  });

  it('opens the files that take no long time to draw, and those with no lines', () => {
    const files = [
      changedFileOf('small.ts', { additions: 1400 }),
      changedFileOf('hidden.ts', { additions: 9000, hunks: null }),
      changedFileOf('long.ts', { additions: 200 }),
      changedFileOf('last.ts')
    ];

    expect([...openAtFirst(files)]).toEqual(['small.ts', 'hidden.ts']);
  });

  it.each([
    [999, '999 B'],
    [1200, '1.2 KB'],
    [120_400, '120 KB'],
    [5_000_000, '5.0 MB']
  ])('reads %i bytes as %s', (bytes, text) => {
    expect(formatBytes(bytes)).toBe(text);
  });

  it.each([
    ['its sizes', { size: { before: 120_000, after: 98_000 } }, 'Not shown line by line: 120 KB → 98 KB'],
    ['its size when it is new', { change: 'added', size: { before: null, after: 10 } }, 'Not shown line by line: 10 B'],
    ['that it is long', { additions: 9000 }, 'Too long to show here'],
    ['that it is empty', { change: 'added', additions: 0, deletions: 0 }, 'Empty file'],
    ['that no line changed', { change: 'renamed', additions: 0, deletions: 0 }, 'No lines changed']
  ] as const)('says of a file without lines %s', (_case, changes, text) => {
    expect(withoutLines(changedFileOf('a', { hunks: null, ...changes }))).toBe(text);
  });
});
