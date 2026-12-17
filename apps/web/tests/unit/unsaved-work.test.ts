import { describe, expect, it } from 'vitest';

import { warningOf } from '~/lib/unsaved-work';

describe('unsaved-work', () => {
  it.each([
    [0, 0, undefined],
    [1, 0, 'Its files go too, with 1 changed file that is not committed.'],
    [0, 2, 'Its files go too, with 2 commits that are not on GitHub.'],
    [3, 1, 'Its files go too, with 3 changed files that are not committed and 1 commit that is not on GitHub.']
  ])('warns of %i files and %i commits', (changedFiles, unpushedCommits, warning) => {
    expect(warningOf({ changedFiles, unpushedCommits })).toBe(warning);
  });
});
