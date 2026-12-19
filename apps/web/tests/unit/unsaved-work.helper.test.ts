import { describe, expect, it } from 'vitest';

import { warningOf } from '~/helpers/unsaved-work.helper';

describe('unsaved-work.helper', () => {
  it.each([
    [0, 0, 0, undefined],
    [1, 0, 0, 'Its files go too, with 1 file or folder that is nowhere else.'],
    [0, 1, 0, 'Its files go too, with 1 changed file that is not committed.'],
    [0, 0, 2, 'Its files go too, with 2 commits that are not on GitHub.'],
    [0, 3, 1, 'Its files go too, with 3 changed files that are not committed and 1 commit that is not on GitHub.'],
    [
      2,
      3,
      1,
      'Its files go too, with 2 files or folders that are nowhere else, 3 changed files that are not committed, and 1 commit that is not on GitHub.'
    ]
  ])('warns of %i other files, %i changed ones and %i commits', (otherFiles, changedFiles, unpushedCommits, warning) => {
    expect(warningOf({ otherFiles, changedFiles, unpushedCommits })).toBe(warning);
  });
});
