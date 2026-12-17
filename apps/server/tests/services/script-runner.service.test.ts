import { tmpdir } from 'node:os';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createScriptRunner } from '../../src/services/script-runner.service.ts';

describe('script-runner.service', () => {
  const runner = createScriptRunner();
  const place = { cwd: tmpdir(), variables: { STAGE: 'test' } };
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('runs a script with the variables of the environment, and without the server’s keys', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'not-for-scripts');

    const result = await runner.run({ ...place, script: 'echo "$STAGE ${ANTHROPIC_API_KEY:-no key}"' });

    expect(result).toEqual({ isOk: true, output: 'test no key' });
  });

  it('stops at the first command that fails, and gives what it wrote until then', async () => {
    const result = await runner.run({ ...place, script: 'echo one\necho two >&2\nfalse\necho three' });

    expect(result.isOk).toBe(false);
    expect(result.output.split('\n').toSorted()).toEqual(['one', 'two']);
  });

  it('ends a script that takes too long or is stopped, with what it started', async () => {
    const script = 'echo begun; (sleep 30; echo late) & wait';
    const stopper = new AbortController();
    const stopped = runner.run({ ...place, script, signal: stopper.signal });
    const late = createScriptRunner(300).run({ ...place, script });
    setTimeout(() => {
      stopper.abort();
    }, 300);

    expect(await stopped).toEqual({ isOk: false, output: 'begun\n\nStopped.' });
    expect(await late).toMatchObject({ isOk: false, output: expect.stringMatching(/^begun\n\nStopped: it took longer/) as string });
  });
});
