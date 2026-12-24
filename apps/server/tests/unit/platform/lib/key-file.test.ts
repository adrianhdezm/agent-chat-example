import { chmodSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { loadKey } from '../../../../src/platform/lib/key-file.ts';

const modeOf = (file: string) => statSync(file).mode & 0o777;

describe('key-file', () => {
  let folder: string;
  let file: string;
  beforeEach(() => {
    folder = mkdtempSync(path.join(tmpdir(), 'key-file-'));
    file = path.join(folder, 'home', 'secret.key');
  });
  afterEach(() => {
    rmSync(folder, { recursive: true });
  });

  it('makes a key the first time, which only this account can read, and gives the same one after', () => {
    const key = loadKey(file);

    expect(key).toHaveLength(32);
    expect(loadKey(file)).toEqual(key);
    expect(modeOf(file)).toBe(0o600);
    expect(modeOf(path.dirname(file))).toBe(0o700);
    expect(readdirSync(path.dirname(file))).toEqual(['secret.key']);
  });

  it('takes a key others could read from them', () => {
    const key = loadKey(file);
    chmodSync(file, 0o644);

    expect(loadKey(file)).toEqual(key);
    expect(modeOf(file)).toBe(0o600);
  });

  it('refuses a file that holds no key, and leaves it as it is', () => {
    loadKey(file);
    writeFileSync(file, 'something else');

    expect(() => loadKey(file)).toThrow(/is not a key of 32 bytes/);
    expect(readFileSync(file, 'utf8')).toBe('something else');
  });
});
