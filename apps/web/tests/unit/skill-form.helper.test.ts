import { describe, expect, it } from 'vitest';

import { MAX_SKILL_FILES } from '@cortex/protocol';

import { fieldsOf, fieldsOfVersion, readFields } from '~/helpers/skill-form.helper';

import { skillOf } from '../utils/stub-api';

const fields = {
  name: 'release-notes',
  description: 'Writes release notes.',
  instructions: 'Group them.',
  files: [],
  invocableBy: 'anyone' as const
};
const file = (path: string, content = '') => ({ path, content });

describe('skill-form.helper', () => {
  it('starts from the skill, or from nothing for a new one', () => {
    const skill = { ...skillOf(1, 'release-notes'), files: [file('notes.md', 'Short.')], invocableBy: 'agent' as const };

    expect(fieldsOf(skill)).toEqual({
      name: 'release-notes',
      description: skill.description,
      instructions: skill.instructions,
      files: skill.files,
      invocableBy: 'agent'
    });
    // A new one can be called, as most are.
    expect(fieldsOf(undefined)).toEqual({ name: '', description: '', instructions: '', files: [], invocableBy: 'anyone' as const });
  });

  it('puts what a version said in the form, and leaves what is the skill’s own as it is: its name, and whether it can be called', () => {
    const version = {
      version: 2,
      description: 'Then.',
      instructions: 'As then.',
      files: [file('then.md')],
      createdAt: '2026-01-01T00:00:00Z'
    };

    expect(fieldsOfVersion(version)).toEqual({ description: 'Then.', instructions: 'As then.', files: [file('then.md')] });
  });

  it('reads a skill from the form, without the space around what was typed', () => {
    expect(readFields({ ...fields, name: ' release-notes ', description: ' Writes release notes.\n' })).toEqual(fields);
  });

  it.each([
    ['a name that is none', { name: 'Release Notes' }, /^Name the skill in lowercase letters/],
    ['no description', { description: ' ' }, 'Describe what the skill does and when to use it.'],
    ['a description that is too long', { description: 'x'.repeat(1025) }, 'The description is too long. The limit is 1,024 characters.'],
    ['no instructions', { instructions: '' }, 'Write what an agent that uses the skill is told.'],
    ['instructions that are too long', { instructions: 'x'.repeat(60_001) }, /^The instructions are too long\. The limit is 60,000/],
    ['a file without a path', { files: [file('notes.md'), file('')] }, 'Give file 2 a path, as scripts/check.sh.'],
    ['a file outside the skill', { files: [file('../notes.md')] }, /^"\.\.\/notes\.md" is not a path in the skill/],
    ['two files at one path', { files: [file('notes.md'), file('Notes.md')] }, /^No two files can share a path/],
    ['too many files', { files: Array.from({ length: MAX_SKILL_FILES + 1 }, (_, index) => file(`${String(index)}.md`)) }, /up to 20 files/],
    ['files that are too long with the instructions', { files: [file('notes.md', 'x'.repeat(60_000))] }, /too long together/]
  ])('says why a skill with %s cannot be saved', (_case, changes, message) => {
    expect(readFields({ ...fields, ...changes })).toEqual(expect.stringMatching(message));
  });
});
