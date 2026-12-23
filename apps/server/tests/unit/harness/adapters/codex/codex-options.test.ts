import { describe, expect, it } from 'vitest';

import { codexOptionsIn } from '../../../../../src/harness/adapters/codex/codex-options.ts';

const profile = { model: null, effort: null, instructions: 'Be brief.' };
const optionsOf = (changes: Partial<Parameters<typeof codexOptionsIn>[2]>) =>
  codexOptionsIn('/app/data/workspace/a', { home: '/app/data/codex' }, { ...profile, ...changes });

describe('codex-options', () => {
  it.each([
    ['the one the agent asks for', 'gpt-6.2-sol', 'max', 'max'],
    ['the model’s own when the agent asks for none', 'gpt-6-sol', null, 'medium'],
    ['that of the default model, for an agent that names no model', null, null, 'low']
  ] as const)('asks its model for an effort, as a setting of the session: %s', (_case, model, effort, expected) => {
    expect(optionsOf({ model, effort }).config).toMatchObject({ model_reasoning_effort: expected });
  });
});
