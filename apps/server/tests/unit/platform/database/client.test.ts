import { mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createDbClient } from '../../../../src/platform/database/client.ts';

describe('client', () => {
  let folder: string;
  beforeEach(() => {
    folder = mkdtempSync(path.join(tmpdir(), 'db-client-'));
  });
  afterEach(() => {
    rmSync(folder, { recursive: true });
  });

  it.each([
    ['one it makes', () => undefined],
    [
      'one that others could read',
      (file: string) => {
        writeFileSync(file, '', { mode: 0o644 });
      }
    ]
  ])('keeps the database for this account alone, with the files beside it: %s', (_case, prepare) => {
    const file = path.join(folder, 'cortex.db');
    prepare(file);

    const { sqlite } = createDbClient(file);
    sqlite.exec('create table a (b)');

    const modes = readdirSync(folder).map((name) => [name, statSync(path.join(folder, name)).mode & 0o777]);
    sqlite.close();
    expect(modes).toEqual([
      ['cortex.db', 0o600],
      ['cortex.db-shm', 0o600],
      ['cortex.db-wal', 0o600]
    ]);
  });
});
