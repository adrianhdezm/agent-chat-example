import { describe, expect, it } from 'vitest';

import { callSkill, matchSkills, mentionAt } from '~/helpers/skill-mention.helper';

const skill = (name: string) => ({ id: name, version: 1, name, description: `What ${name} does.`, invocableBy: 'anyone' as const });

describe('skill-mention.helper', () => {
  it.each([
    ['a slash alone', '/', 1, { start: 0, query: '' }],
    ['the start of a name', '/rel', 4, { start: 0, query: 'rel' }],
    ['a name after other words', 'please use /release-no', 22, { start: 11, query: 'release-no' }],
    ['a name on a new line', 'first\n/no', 9, { start: 6, query: 'no' }],
    ['the part before the caret, with more behind it', '/release-notes now', 4, { start: 0, query: 'rel' }]
  ])('finds the name being typed: %s', (_case, text, caret, expected) => {
    expect(mentionAt(text, caret)).toEqual(expected);
  });

  it.each([
    ['no slash', 'release', 7],
    ['a slash within a word', 'and/or', 6],
    ['a path', '/usr/local', 10],
    ['a name that is finished, with the caret after its space', '/release-notes ', 15],
    ['a capital, which no name has', '/Rel', 4],
    ['a caret before the slash', 'use /rel', 3]
  ])('finds none for %s', (_case, text, caret) => {
    expect(mentionAt(text, caret)).toBeNull();
  });

  it('lists the skills whose name has what was typed, those that begin with it first, and all of them for a slash alone', () => {
    const skills = [skill('code-review'), skill('release-notes'), skill('review-notes')];
    const names = (query: string) => matchSkills(skills, query).map(({ name }) => name);

    expect(names('')).toEqual(['code-review', 'release-notes', 'review-notes']);
    expect(names('re')).toEqual(['release-notes', 'review-notes', 'code-review']);
    expect(names('notes')).toEqual(['release-notes', 'review-notes']);
    expect(names('x')).toEqual([]);
  });

  it.each([
    { where: 'at the end', text: '/rel', caret: 4, called: { text: '/release-notes ', caret: 15 } },
    {
      where: 'in the middle, with one space to what follows',
      text: 'use /rel for v2',
      caret: 8,
      called: { text: 'use /release-notes for v2', caret: 19 }
    },
    {
      where: 'over the rest of the word behind the caret',
      text: 'use /release-not for v2',
      caret: 8,
      called: { text: 'use /release-notes for v2', caret: 19 }
    }
  ])('calls the skill where its name was being typed, and puts the caret after it: $where', ({ text, caret, called }) => {
    const typed = mentionAt(text, caret);

    expect(typed && callSkill(text, caret, typed, 'release-notes')).toEqual(called);
  });
});
