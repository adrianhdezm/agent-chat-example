import { describe, expect, it } from 'vitest';

import { describeSkill, skillsOfAgent } from '~/helpers/skill.helper';

import { skillOf } from '../utils/stub-api';

const file = (path: string) => ({ path, content: '' });

describe('skill.helper', () => {
  it.each([
    ['no files', 1, [], 'Version 1'],
    ['one file', 3, [file('notes.md')], 'Version 3, 1 file'],
    ['several files', 12, [file('notes.md'), file('check.sh')], 'Version 12, 2 files']
  ])('says which version a skill with %s is at', (_case, version, files, expected) => {
    expect(describeSkill({ version, files })).toBe(expected);
  });

  it('finds the skills an agent has, and none without an agent', () => {
    const [notes, docs] = [skillOf(1, 'release-notes'), skillOf(2, 'docs')];

    expect(skillsOfAgent({ skillIds: [docs.id, 'deleted'] }, [notes, docs])).toEqual([docs]);
    expect(skillsOfAgent(undefined, [notes, docs])).toEqual([]);
  });
});
