import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AppServer } from '../src/app-server.ts';

const FAKE_CODEX = path.resolve(import.meta.dirname, '../testing/fake-codex');

describe('AppServer', () => {
  let cwd: string;
  beforeEach(() => {
    cwd = realpathSync(mkdtempSync(path.join(tmpdir(), 'app-server-test-')));
  });
  afterEach(() => {
    rmSync(cwd, { recursive: true, force: true });
  });

  it('kills a Codex that does not end when asked to, and settles once it has ended', async () => {
    // Arrange
    const env = { PATH: process.env.PATH ?? '', FAKE_CODEX_IGNORE_TERM: '1' };
    const server = new AppServer(
      { executablePath: FAKE_CODEX, args: [], env, cwd },
      { notification: () => undefined, exit: () => undefined },
      { killAfterMs: 300 }
    );
    // Answered once it runs, and so listens for the signal it ignores.
    await server.request('initialize', { clientInfo: { name: 'test', title: null, version: '0' }, capabilities: null });

    // Act
    const startedAt = Date.now();
    await server.close();

    // Assert
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(300);
    await expect(server.request('thread/start', { cwd })).rejects.toThrow('no process');
  });
});
