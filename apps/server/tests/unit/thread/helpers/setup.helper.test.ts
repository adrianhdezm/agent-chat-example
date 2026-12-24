import { describe, expect, it } from 'vitest';

import { setupFailure, setupVariables } from '../../../../src/thread/helpers/setup.helper.ts';

describe('setup.helper', () => {
  it('gives a command what the user has, without what Cortex runs on', () => {
    const env = {
      HOME: '/home/me',
      NPM_TOKEN: 'theirs',
      GITHUB_TOKEN: 'theirs',
      PATH: '/cortex/node_modules/.bin:/usr/bin:/bin',
      ANTHROPIC_API_KEY: 'x',
      OPENAI_API_KEY: 'x',
      DATABASE_URL: 'data/cortex.db',
      NODE_ENV: 'production',
      PORT: '3001',
      npm_config_user_agent: 'pnpm'
    };

    expect(setupVariables(env, '/threads/one/api')).toEqual({
      HOME: '/home/me',
      NPM_TOKEN: 'theirs',
      GITHUB_TOKEN: 'theirs',
      PATH: '/usr/bin:/bin',
      CI: 'true',
      NPM_CONFIG_WORKSPACE_DIR: '/threads/one/api'
    });
  });

  it.each([
    ['the last lines', Array.from({ length: 10 }, (_, line) => String(line)).join('\n\n'), '2\n3\n4\n5\n6\n7\n8\n9'],
    ['no login', 'GET https://me:secret@npm.example/x failed', 'GET https://npm.example/x failed'],
    ['that there is nothing to say', ' \n', 'it did not say why']
  ])('says of a failure %s', (_case, output, said) => {
    expect(setupFailure(output)).toBe(said);
  });
});
