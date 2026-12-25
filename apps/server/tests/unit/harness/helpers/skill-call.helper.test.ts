import { describe, expect, it } from 'vitest';

import { skillCalls } from '../../../../src/harness/helpers/skill-call.helper.ts';

const names = ['release-notes', 'notes', 'code-review'];
const called = (content: string) => skillCalls(content, names).map(({ name }) => name);

describe('skill-call.helper', () => {
  it.each([
    ['at the start of a message', '/release-notes for v2', ['release-notes']],
    ['alone', '/notes', ['notes']],
    ['after other words', 'Please use /code-review on this', ['code-review']],
    ['on a line of its own', 'Two things:\n/notes\nand more', ['notes']],
    ['more than once, in the order they are called', 'First /code-review then /release-notes', ['code-review', 'release-notes']],
    ['after lines that are quoted', '> +Run /notes first\n\nPlease /code-review this', ['code-review']],
    [
      'before the mark that ends a clause or a sentence',
      'Use /notes, then /code-review. Or /release-notes?',
      ['notes', 'code-review', 'release-notes']
    ]
  ])('finds a skill that is called %s', (_case, content, expected) => {
    expect(called(content)).toEqual(expected);
  });

  it.each([
    ['a skill the agent has not', '/deploy now'],
    ['a path or a file', 'Read /notes/today.md and /usr/local/notes and /notes.md'],
    ['a name within a word, or after a bracket', 'see docs/notes or and/notes or (/notes)'],
    ['a name with more to it', '/notes-old and /notes_2 and /Notes'],
    ['a name without its slash', 'release-notes'],
    ['a line that is quoted', '> +Run /notes first\n> /notes\n\nWhy?']
  ])('leaves %s as it was typed', (_case, content) => {
    expect(called(content)).toEqual([]);
  });

  it('says where each call is, from its slash to the end of the name, and where what follows it begins', () => {
    const content = 'Use /notes here';

    const [call] = skillCalls(content, names);

    expect(call).toEqual({ name: 'notes', start: 4, end: 10, after: 10 });
    expect(content.slice(call?.start, call?.end)).toBe('/notes');
  });

  it.each([':', ',', '.', '?', '!', ';', ')', '?!'])('has what follows a call begin past a "%s" right after the name', (marks) => {
    const content = `/notes${marks} for v2`;

    const [call] = skillCalls(content, names);

    expect(content.slice(call?.start, call?.end)).toBe('/notes');
    expect(content.slice(call?.after)).toBe(' for v2');
  });
});
