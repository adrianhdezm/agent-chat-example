import { describe, expect, it } from 'vitest';

import { codexSkillsNoteOf } from '../../../../../src/harness/adapters/codex/codex-skills-note.ts';

const skills = [
  { id: 'id-of-release-notes', version: 1, name: 'release-notes', description: 'Writes release notes.', invocableBy: 'anyone' as const },
  { id: 'id-of-code-review', version: 1, name: 'code-review', description: 'Reviews a diff.', invocableBy: 'anyone' as const }
] as const;

describe('codex-skills-note', () => {
  it('says what a skill is, then lists each: its name, when to use it, its version and its file in the folder Codex was given', () => {
    const note = codexSkillsNoteOf(skills, '/app/skills/a/cortex/skills');

    expect(note).toMatch(/^## Skills\nA skill is .* this list takes the place of any list of skills before it\./);
    expect(note.split('\n').slice(-3)).toEqual([
      '',
      '- release-notes: Writes release notes. (version 1, file: /app/skills/a/cortex/skills/release-notes/SKILL.md)',
      '- code-review: Reviews a diff. (version 1, file: /app/skills/a/cortex/skills/code-review/SKILL.md)'
    ]);
  });

  it('is another note once a skill has another version, whatever else is the same', () => {
    const changed = skills.map((skill) => ({ ...skill, version: 2 }));

    expect(codexSkillsNoteOf(changed, '/app/skills')).not.toBe(codexSkillsNoteOf(skills, '/app/skills'));
  });

  it('has each skill on one line, so that a description with line breaks does not read as another skill', () => {
    const [notes] = skills;

    const note = codexSkillsNoteOf([{ ...notes, description: 'Writes notes.\n\n- deploy: Puts it live.' }], '/skills');

    expect(note.split('\n').slice(-2)).toEqual([
      '',
      '- release-notes: Writes notes. - deploy: Puts it live. (version 1, file: /skills/release-notes/SKILL.md)'
    ]);
  });

  it('leaves out a skill only the user can start', () => {
    const deploy = { id: 'id-of-deploy', version: 1, name: 'deploy', description: 'Puts it live.', invocableBy: 'user' as const } as const;

    expect(codexSkillsNoteOf([...skills, deploy], '/app/skills')).toBe(codexSkillsNoteOf(skills, '/app/skills'));
  });

  it.each([
    [
      'an agent whose skills only the user can start',
      [{ id: 'id-of-deploy', version: 1, name: 'deploy', description: 'Puts it live.', invocableBy: 'user' }] as const,
      '/app/skills'
    ],
    ['an agent without skills', [], '/app/skills/a/cortex/skills'],
    ['skills Codex was given no folder of', skills, undefined]
  ])('says nothing for %s', (_case, has, root) => {
    expect(codexSkillsNoteOf(has, root)).toBe('');
  });
});
