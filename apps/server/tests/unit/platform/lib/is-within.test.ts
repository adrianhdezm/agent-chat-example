import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { isWithin } from '../../../../src/platform/lib/is-within.ts';

describe('is-within', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'is-within-test-'));
    mkdirSync(path.join(root, 'open'));
    symlinkSync(path.join(root, 'open'), path.join(root, 'link'));
  });
  afterEach(() => {
    rmSync(root, { recursive: true });
  });

  it.each([
    ['the folder itself', 'open', true],
    ['one in it that is not there yet', 'open/a/b', true],
    ['one that a link leads into it', 'link/a', true],
    ['one beside it with a name that starts alike', 'opened', false],
    ['the one it is in', '.', false]
  ])('says of %s whether it is in the folder', (_case, folder, expected) => {
    expect(isWithin(path.join(root, folder), [path.join(root, 'open')])).toBe(expected);
  });
});
