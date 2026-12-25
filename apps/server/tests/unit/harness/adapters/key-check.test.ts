import { afterEach, describe, expect, it, vi } from 'vitest';

import { ClaudeHarness } from '../../../../src/harness/adapters/claude/claude-harness.ts';
import { CodexHarness } from '../../../../src/harness/adapters/codex/codex-harness.ts';
import { startModelsList } from '../../../utils/fake-models-list.ts';

const noSignal = new AbortController().signal;
/** Nothing answers there. */
const NOWHERE = 'http://127.0.0.1:9';

const claude = (login: { apiKey?: string; authToken?: string; baseUrl?: string }) => {
  // The harness sets it: this has it put back.
  vi.stubEnv('CLAUDE_CONFIG_DIR', '/nowhere/claude');
  return new ClaudeHarness('/nowhere/claude', {
    privatePaths: [],
    login: { apiKey: undefined, authToken: undefined, baseUrl: undefined, ...login }
  });
};
const codex = (baseUrl: string) => new CodexHarness('/nowhere/codex', { apiKey: 'a-key', gateway: { baseUrl, name: 'Gateway' } });

describe('the check of a key', () => {
  let list: Awaited<ReturnType<typeof startModelsList>> | undefined;
  afterEach(() => {
    list?.close();
    list = undefined;
    vi.unstubAllEnvs();
  });

  it.each([
    [200, 'ready'],
    [401, 'refused'],
    // A gateway without a list of models, which did not refuse the key.
    [404, 'ready'],
    [403, 'unverified'],
    [500, 'unverified'],
    // Not followed: the key is for this address alone.
    [302, 'unverified']
  ])('takes a %i for a login that is %s, on both harnesses', async (status, expected) => {
    list = await startModelsList(status);

    const found = [
      await claude({ apiKey: 'a-key', baseUrl: list.url }).checkLogin(noSignal),
      await codex(`${list.url}/v1/`).checkLogin(noSignal)
    ];

    expect(found).toEqual([expected, expected]);
    expect(list.asked.map(({ path }) => path)).toEqual(['/v1/models?limit=1', '/v1/models']);
  });

  it('says that a login could not be tried where nothing answers', async () => {
    const found = [await claude({ apiKey: 'a-key', baseUrl: NOWHERE }).checkLogin(noSignal), await codex(NOWHERE).checkLogin(noSignal)];

    expect(found).toEqual(['unverified', 'unverified']);
  });

  it('tries Claude with the token when there is a key too, as its SDK does', async () => {
    list = await startModelsList(200);

    await claude({ apiKey: 'a-key', baseUrl: list.url }).checkLogin(noSignal);
    await claude({ apiKey: 'a-key', authToken: 'a-token', baseUrl: list.url }).checkLogin(noSignal);

    expect(list.asked.map(({ headers }) => [headers['x-api-key'], headers.authorization])).toEqual([
      ['a-key', undefined],
      [undefined, 'Bearer a-token']
    ]);
  });

  it('knows whether Claude has a login at all', () => {
    expect([claude({}), claude({ apiKey: 'a-key' }), claude({ authToken: 'a-token' })].map((harness) => harness.hasCredentials())).toEqual([
      false,
      true,
      true
    ]);
  });
});
