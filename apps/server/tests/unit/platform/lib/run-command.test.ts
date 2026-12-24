import { describe, expect, it } from 'vitest';

import { runCommand } from '../../../../src/platform/lib/run-command.ts';

const { signal } = new AbortController();

describe('run-command', () => {
  it('gives what a program wrote and how it ended', async () => {
    const result = await runCommand('sh', ['-c', 'echo out; echo $NAME >&2; exit 3'], { env: { ...process.env, NAME: 'err' }, signal });

    expect(result).toEqual({ exitCode: 3, stdout: 'out\n', stderr: 'err\n' });
  });

  it('fails when there is no such program', async () => {
    await expect(runCommand('/nowhere/program', [], { env: {}, signal })).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('ends a program with what it started once it is aborted, and fails with the reason', async () => {
    const controller = new AbortController();
    // The pipe closes only when the inner one has ended too.
    const running = runCommand('sh', ['-c', 'sleep 60 & wait'], { env: process.env, signal: controller.signal });

    controller.abort(new Error('no longer wanted'));

    await expect(running).rejects.toThrow('no longer wanted');
  });
});
