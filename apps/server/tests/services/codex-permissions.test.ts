import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { codexPermissions } from '../../src/helpers/codex-permissions.helper.ts';

/** The `codex` the SDK runs. */
function installedCodex(): string {
  const sdk = createRequire(import.meta.resolve('@openai/codex-sdk'));
  return path.join(path.dirname(sdk.resolve('@openai/codex/package.json')), 'bin', 'codex.js');
}

/**
 * Commands in the sandbox of the real Codex, which needs no login for it. An update that no longer knows these settings, or takes them
 * otherwise, must fail here, before an agent gets to use them. Nothing here leaves the machine.
 */
describe.runIf(process.platform === 'darwin')('codex-permissions, with the real Codex', () => {
  let folder: string;
  let address: string;
  const server = createServer((_request, response) => response.end('reached'));
  beforeAll(async () => {
    folder = realpathSync(mkdtempSync(path.join(tmpdir(), 'codex-permissions-test-')));
    for (const name of ['work', 'private', 'home', 'tmp']) {
      mkdirSync(path.join(folder, name));
    }
    writeFileSync(path.join(folder, 'private', 'key'), 'a key');
    writeFileSync(path.join(folder, 'other'), 'something else');
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const at = server.address();
    address = `http://127.0.0.1:${typeof at === 'object' && at ? String(at.port) : ''}`;
  });
  afterAll(() => {
    server.close();
    rmSync(folder, { recursive: true, force: true });
  });

  /** Runs a command as an agent in `folder/work` would, and gives what it writes. */
  function run(websites: readonly string[], ...command: string[]): Promise<string> {
    const settings = codexPermissions(websites, [path.join(folder, 'private'), path.join(folder, 'not-there')]);
    const args = [installedCodex(), 'sandbox', ...settings.flatMap((setting) => ['-c', setting]), '--', ...command];
    // Without the temporary folder, which the test's own is in and commands can write in.
    const options = {
      cwd: path.join(folder, 'work'),
      env: { ...process.env, CODEX_HOME: path.join(folder, 'home'), TMPDIR: path.join(folder, 'tmp') }
    };
    return new Promise((resolve) => {
      // Not whether it failed: it does whenever the command does.
      execFile(process.execPath, args, options, (_err, stdout, stderr) => {
        resolve(stdout.trim() || stderr);
      });
    });
  }

  /** What curl says of an address: the answer of the proxy, if it went through one, and of the website. */
  const reach = (websites: readonly string[], ...curl: string[]) =>
    run(websites, 'curl', '-s', '-m', '5', '-o', '/dev/null', '-w', '%{http_connect} %{http_code}', ...curl);

  it('refuses a website that is not allowed', async () => {
    expect(await reach(['example.com', '*.example.com'], 'https://example.org')).toBe('403 000');
    expect(await reach(['*.example.com'], 'https://example.com')).toBe('403 000');
    expect(await reach(['example.com'], 'https://notexample.com')).toBe('403 000');
  }, 30_000);

  it('reaches nothing on this machine, through the proxy or past it, nor anything past it', async () => {
    expect(await reach(['example.com'], address)).toBe('000 403');
    expect(await reach(['example.com'], '--noproxy', '*', address)).toBe('000 000');
    expect(await reach(['example.com'], '--noproxy', '*', 'https://example.com')).toBe('000 000');
  }, 30_000);

  it('has no network without websites', async () => {
    expect(await reach([], address)).toBe('000 000');
    expect(await reach([], 'https://example.com')).toBe('000 000');
  }, 30_000);

  it('writes only in its own folder, and reads all but what is private', async () => {
    expect(await run([], 'cat', '../other')).toBe('something else');
    expect(await run([], 'cat', '../private/key')).toContain('Operation not permitted');
    await run(['example.com'], 'touch', 'mine', '../theirs');
    expect(existsSync(path.join(folder, 'work', 'mine'))).toBe(true);
    expect(existsSync(path.join(folder, 'theirs'))).toBe(false);
  }, 30_000);
});
