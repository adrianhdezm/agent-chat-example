import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createGitHub } from '../../src/services/github.service.ts';

const FIXTURES = path.resolve(import.meta.dirname, '../fixtures');

describe('github.service', () => {
  let folder: string;
  const calls = () => readFileSync(path.join(folder, 'calls'), 'utf8').trim().split('\n');
  beforeEach(() => {
    folder = mkdtempSync(path.join(tmpdir(), 'github-test-'));
    vi.stubEnv('FAKE_GH_LOG', path.join(folder, 'calls'));
    vi.stubEnv('PATH', `${FIXTURES}:${process.env.PATH ?? ''}`);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(folder, { recursive: true, force: true });
  });

  const gitHub = createGitHub();

  it.each([
    ['github.com', 'me/app', 'me'],
    ['github.example.com', 'github.example.com/me/app', 'me_corp']
  ])('asks %s, where %s is', async (host, fullName, account) => {
    expect(await gitHub.status(host)).toEqual({ status: 'ready', account });
    expect(await gitHub.repository(fullName)).toEqual({ fullName, mainBranch: 'main', canPush: true });
    expect(await gitHub.repository(fullName.replace('app', 'nowhere'))).toBeUndefined();
    expect(await gitHub.branches(fullName)).toEqual(['main', 'feat/one']);
    expect(calls().every((call) => call.includes(`--hostname ${host}`))).toBe(true);
  });

  it('sends nothing to a host gh has no login for, as a token could go with it', async () => {
    expect(await gitHub.status('evil.example')).toEqual({ status: 'logged_out' });
    expect(await gitHub.repository('evil.example/me/app')).toBeUndefined();
    expect(await gitHub.branches('evil.example/me/app')).toEqual([]);

    expect(new Set(calls())).toEqual(new Set(['auth status --hostname evil.example']));
  });
});
