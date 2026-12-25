import { describe, expect, it } from 'vitest';

import { MODELS } from '@cortex/protocol';

import { offeredModels } from '~/helpers/model.helper';

describe('model.helper', () => {
  it.each([
    ['claude', ['claude-fable-5-2', 'claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5']],
    ['codex', ['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna']]
  ] as const)('offers the latest of each family of %s, and each other model as an earlier version', (harness, expected) => {
    const { latest, earlier } = offeredModels(harness);

    expect(latest.map(({ model }) => model)).toEqual(expected);
    expect([...expected, ...earlier].toSorted()).toEqual([...MODELS[harness]].toSorted());
  });
});
