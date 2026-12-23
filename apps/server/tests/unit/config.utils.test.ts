import { afterEach, describe, expect, it, vi } from 'vitest';

import { modelEnv } from '../../src/config.utils.ts';

describe('config.utils', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ['a model of the harness', 'gpt-6.2-sol', 'gpt-6.2-sol'],
    ['none, when it is left empty', '', undefined]
  ])('reads %s', (_case, value, expected) => {
    vi.stubEnv('CODEX_MODEL', value);

    expect(modelEnv('CODEX_MODEL', 'codex')).toBe(expected);
  });

  it.each([
    ['a model there is not', 'gpt-x'],
    ['a model of the other harness', 'claude-opus-5-6']
  ])('refuses %s, and says which there are', (_case, value) => {
    vi.stubEnv('CODEX_MODEL', value);

    expect(() => modelEnv('CODEX_MODEL', 'codex')).toThrow(`CODEX_MODEL is ${value}, which is not one of gpt-6.3-astra, `);
  });
});
