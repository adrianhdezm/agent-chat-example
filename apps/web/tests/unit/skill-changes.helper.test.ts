import { describe, expect, it } from 'vitest';

import { describeSkillChanges } from '~/helpers/skill-changes.helper';

import { skillOf } from '../utils/stub-api';

const [notes, docs, style] = [skillOf(1, 'release-notes'), skillOf(2, 'docs'), skillOf(3, 'style')];

describe('skill-changes.helper', () => {
  it('says which skills were added, updated and removed, by name', () => {
    expect(describeSkillChanges([notes, style], [docs, { ...notes, version: 2 }])).toBe('docs added, release-notes updated, style removed');
  });

  it.each([
    ['its name', { name: 'changelog' }, 'changelog updated'],
    ['who can start it', { invocableBy: 'user' }, 'release-notes updated']
  ] as const)('says that a skill was updated when %s changed, which adds no version', (_what, change, said) => {
    expect(describeSkillChanges([notes], [{ ...notes, ...change }])).toBe(said);
  });

  it('says nothing of the same skills, in any order', () => {
    expect(describeSkillChanges([notes, docs], [docs, notes])).toBeNull();
    expect(describeSkillChanges([], [])).toBeNull();
  });
});
