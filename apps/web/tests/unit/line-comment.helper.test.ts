import { describe, expect, it } from 'vitest';

import { type LineComment, type LinePosition, describeLines, isInPlace, linesBetween, toMessage } from '~/helpers/line-comment.helper';

const HUNKS = '@@ -1,3 +1,3 @@\n first\n-old\n+new\n last\n@@ -10 +10,2 @@ function f() {\n ten\n+eleven\n\\ No newline at end of file\n';
const added = (line: number): LinePosition => ({ side: 'additions', line });
const removed = (line: number): LinePosition => ({ side: 'deletions', line });

describe('line-comment', () => {
  it.each([
    ['one line', added(2), added(2), ['+new']],
    ['one that was taken out', removed(2), removed(2), ['-old']],
    ['one in both versions, by its number before', removed(10), removed(10), [' ten']],
    ['several, from the last to the first', added(3), removed(2), ['-old', '+new', ' last']],
    ['some of two parts of the file', added(3), added(11), [' last', ' ten', '+eleven']]
  ])('finds %s', (_case, one, other, lines) => {
    expect(linesBetween(HUNKS, one, other)?.lines).toEqual(lines);
  });

  it('finds none that are not in the diff', () => {
    expect(linesBetween(HUNKS, added(1), added(7))).toBeNull();
  });

  it('tells whether the lines are still as they were', () => {
    const lines = linesBetween(HUNKS, removed(2), added(2));

    expect(lines && isInPlace(lines, HUNKS)).toBe(true);
    expect(lines && isInPlace(lines, HUNKS.replace('+new', '+newer'))).toBe(false);
  });

  it.each([
    [added(2), added(2), 'line 2'],
    [added(2), added(4), 'lines 2 to 4'],
    [removed(2), removed(3), 'lines 2 to 3 before the change'],
    [removed(2), added(3), 'line 2 before the change to line 3']
  ])('says where they are: %o %o', (start, end, text) => {
    expect(describeLines({ start, end })).toBe(text);
  });

  it('repeats only the first lines of many', () => {
    const lines = Array.from({ length: 25 }, (_, index) => `+${String(index)}`);
    const comment: LineComment = { id: '1', repository: 'api', path: 'a.ts', start: added(1), end: added(25), lines, text: 'Too much' };

    expect(toMessage([comment])).toMatch(/^A comment on your changes:\n\napi\/a.ts, lines 1 to 25:\n> \+0\n[^]*> \+19\n> …\n\nToo much$/);
  });
});
