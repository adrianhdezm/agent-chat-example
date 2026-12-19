import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AsyncQueue } from '../src/async-queue.ts';
import { type CodexCredentials, findCodex, hasCredentials, query } from '../src/index.ts';

const gateway = { baseUrl: 'http://localhost:9000/openai/v1', name: 'Local proxy' };

describe('credentials', () => {
  let home: string;
  beforeEach(() => {
    home = mkdtempSync(path.join(tmpdir(), 'codex-credentials-test-'));
  });
  afterEach(() => {
    rmSync(home, { recursive: true, force: true });
  });

  it.each<[string, CodexCredentials, boolean, boolean]>([
    ['a key', { apiKey: 'sk-test' }, false, true],
    ['a saved login', {}, true, true],
    ['neither', {}, false, false],
    ['a key for a gateway', { apiKey: 'sk-test', gateway }, true, true],
    ['only a saved login for a gateway, which would get its tokens', { gateway }, true, false]
  ])('can log in or not with %s', (_case, credentials, hasLogin, expected) => {
    if (hasLogin) {
      writeFileSync(path.join(home, 'auth.json'), '{}');
    }

    expect(hasCredentials(home, credentials)).toBe(expected);
  });

  it('finds the login where the real Codex keeps it', () => {
    const env = { PATH: process.env.PATH ?? '', HOME: home, CODEX_HOME: home };
    const args = ['-c', 'cli_auth_credentials_store="file"', 'login', '--with-api-key'];

    execFileSync(findCodex().executablePath, args, { env, input: 'sk-test', stdio: ['pipe', 'ignore', 'ignore'] });

    expect(hasCredentials(home, {})).toBe(true);
  });

  it('runs no query for a gateway without a key', () => {
    expect(() => query({ prompt: new AsyncQueue<string>(), options: { cwd: home, gateway } })).toThrow('A gateway needs an apiKey');
  });
});
