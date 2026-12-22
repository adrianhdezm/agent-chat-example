import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { resolveFolder } from '../../../../src/platform/lib/folder.ts';

describe('folder', () => {
  it.each([
    ['data/codex', '/app/data/codex'],
    ['/srv/codex', '/srv/codex'],
    ['~/.codex', path.join(os.homedir(), '.codex')],
    ['~', os.homedir()]
  ])('resolves %s from the root, or from the home folder', (folder, expected) => {
    expect(resolveFolder('/app', folder)).toBe(expected);
  });
});
