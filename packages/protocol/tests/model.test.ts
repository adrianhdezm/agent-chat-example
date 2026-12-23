import { describe, expect, it } from 'vitest';

import { EFFORTS, MODELS, MODEL_EFFORT, effortOn } from '../src/index.ts';

describe('model', () => {
  it('has an effort of its own, or none, for every model there is', () => {
    expect(Object.keys(MODEL_EFFORT).toSorted()).toEqual([...MODELS.claude, ...MODELS.codex].toSorted());
    expect(Object.values(MODEL_EFFORT).every((effort) => effort === null || EFFORTS.includes(effort))).toBe(true);
  });

  it.each([
    ['the one asked for', 'claude-opus-5-5', 'max', 'max'],
    ['its own when none is asked for', 'claude-opus-5', null, 'high'],
    ['none for a model that takes none, whatever is asked', 'claude-haiku-4-5', 'high', null]
  ] as const)('has a model work with an effort: %s', (_case, model, asked, expected) => {
    expect(effortOn(model, asked)).toBe(expected);
  });
});
