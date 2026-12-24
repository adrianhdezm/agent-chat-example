import { linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { detachHardLinks } from '../../../../src/platform/lib/detach-hard-links.ts';

describe('detach-hard-links', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'links-'));
  });
  afterEach(() => {
    rmSync(root, { recursive: true });
  });

  it('gives each linked file a copy of its own, as it was, and leaves the rest', async () => {
    const [store, folder] = [path.join(root, 'store'), path.join(root, 'folder')];
    mkdirSync(store);
    mkdirSync(path.join(folder, 'deep/er'), { recursive: true });
    writeFileSync(path.join(store, 'run.sh'), 'shared', { mode: 0o755 });
    linkSync(path.join(store, 'run.sh'), path.join(folder, 'deep/er/run.sh'));
    writeFileSync(path.join(folder, 'own.txt'), 'own');
    symlinkSync(store, path.join(folder, 'out'));
    const own = statSync(path.join(folder, 'own.txt')).ino;

    await detachHardLinks(folder, new AbortController().signal);

    const copy = path.join(folder, 'deep/er/run.sh');
    expect(statSync(copy)).toMatchObject({ nlink: 1, mode: statSync(path.join(store, 'run.sh')).mode });
    expect(readFileSync(copy, 'utf8')).toBe('shared');
    expect(readdirSync(path.join(folder, 'deep/er'))).toEqual(['run.sh']);
    expect(statSync(path.join(folder, 'own.txt')).ino).toBe(own);
    expect(statSync(path.join(store, 'run.sh')).nlink).toBe(1);
  });
});
