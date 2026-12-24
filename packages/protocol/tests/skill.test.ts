import { describe, expect, it } from 'vitest';

import { MAX_SKILL_LENGTH, newSkillSchema, skillFileSchema, skillNameSchema } from '../src/index.ts';

const notes = {
  name: 'release-notes',
  description: 'Writes release notes.',
  instructions: 'Group them.',
  files: [],
  invocableBy: 'anyone'
};
const file = (path: string, content = '') => ({ path, content });

describe('skill', () => {
  it.each(['notes', 'release-notes', 'v2', 'a-b-c'])('takes the name %s', (name) => {
    expect(skillNameSchema.safeParse(name).success).toBe(true);
  });

  it.each(['', 'Notes', 'release notes', '-notes', 'notes-', 'release--notes', 'notes_2', 'n'.repeat(65)])(
    'refuses the name "%s"',
    (name) => {
      expect(skillNameSchema.safeParse(name).success).toBe(false);
    }
  );

  it.each(['notes.md', 'scripts/check.sh', 'assets/a_b/c-d.txt', '_private.md'])('takes a file at %s', (path) => {
    expect(skillFileSchema.safeParse(file(path)).success).toBe(true);
  });

  it.each(['', '/etc/passwd', '../notes.md', 'scripts/../../notes.md', '.env', 'scripts/', 'a b.md', 'SKILL.md', 'skill.md', 'a\\b.md'])(
    'refuses a file at "%s"',
    (path) => {
      expect(skillFileSchema.safeParse(file(path)).success).toBe(false);
    }
  );

  it.each([
    ['share a path, in any case', [file('Notes.md'), file('notes.md')]],
    ['are a file and its folder', [file('scripts'), file('scripts/check.sh')]]
  ])('refuses two files that %s', (_case, files) => {
    expect(newSkillSchema.safeParse({ ...notes, files }).success).toBe(false);
  });

  it('takes files whose names only begin alike', () => {
    const files = [file('scripts.md'), file('scripts/check.sh'), file('scripts/check.sh.txt')];

    expect(newSkillSchema.safeParse({ ...notes, files }).success).toBe(true);
  });

  it('refuses instructions and files that are too long together, and takes them at the limit', () => {
    const files = [file('notes.md', 'x'.repeat(MAX_SKILL_LENGTH - notes.instructions.length))];

    expect(newSkillSchema.safeParse({ ...notes, files }).success).toBe(true);
    expect(newSkillSchema.safeParse({ ...notes, files: [...files, file('more.md', 'x')] }).success).toBe(false);
  });
});
