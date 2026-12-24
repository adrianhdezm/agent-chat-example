import { describe, expect, it } from 'vitest';

import { codexSkillsNoteOf } from '../../../../../src/harness/adapters/codex/codex-skills-note.ts';

const skills = [
  { name: 'release-notes', description: 'Writes release notes.', invocableBy: 'anyone' as const },
  { name: 'code-review', description: 'Reviews a diff.', invocableBy: 'anyone' as const }
] as const;

describe('codex-skills-note', () => {
  it('says what a skill is, then lists each: its name, when to use it, and its file in the folder Codex was given', () => {
    const note = codexSkillsNoteOf(skills, '/app/skills/a/cortex/skills');

    expect(note).toMatch(/^## Skills\nA skill is .* this list takes the place of any list of skills before it\./);
    expect(note.split('\n').slice(-3)).toEqual([
      '',
      '- release-notes: Writes release notes. (file: /app/skills/a/cortex/skills/release-notes/SKILL.md)',
      '- code-review: Reviews a diff. (file: /app/skills/a/cortex/skills/code-review/SKILL.md)'
    ]);
  });

  it('leaves out a skill only the user can start', () => {
    const deploy = { name: 'deploy', description: 'Puts it live.', invocableBy: 'user' as const } as const;

    expect(codexSkillsNoteOf([...skills, deploy], '/app/skills')).toBe(codexSkillsNoteOf(skills, '/app/skills'));
  });

  it.each([
    [
      'an agent whose skills only the user can start',
      [{ name: 'deploy', description: 'Puts it live.', invocableBy: 'user' }] as const,
      '/app/skills'
    ],
    ['an agent without skills', [], '/app/skills/a/cortex/skills'],
    ['skills Codex was given no folder of', skills, undefined]
  ])('says nothing for %s', (_case, has, root) => {
    expect(codexSkillsNoteOf(has, root)).toBe('');
  });
});
