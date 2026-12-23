import { describe, expect, it } from 'vitest';

import { toSkillFolder, toSkillMarkdown } from '../../../../src/thread/helpers/skill-folder.helper.ts';

const skill = {
  id: 'kept-1',
  threadId: 'thread-1',
  skillId: 'skill-1',
  version: 2,
  name: 'release-notes',
  isUserInvocable: true,
  description: 'Writes release notes.',
  instructions: '# Release notes\n\nGroup them.',
  files: [{ path: 'scripts/list.sh', content: 'git log' }]
};

describe('skill-folder.helper', () => {
  it('writes a skill as its SKILL.md: the name and the description at the top, then the instructions', () => {
    expect(toSkillMarkdown(skill)).toBe(
      '---\nname: release-notes\ndescription: "Writes release notes."\n---\n\n# Release notes\n\nGroup them.\n'
    );
  });

  it('says that no message can call a skill as Claude reads it, and nothing of it for one that can be called', () => {
    expect(
      toSkillMarkdown({ ...skill, isUserInvocable: false })
        .split('\n')
        .slice(0, 5)
    ).toEqual(['---', 'name: release-notes', 'description: "Writes release notes."', 'user-invocable: false', '---']);
    expect(toSkillMarkdown(skill)).not.toContain('user-invocable');
  });

  it('keeps a description on its one line, whatever is in it', () => {
    const description = 'Use it for "notes": a changelog.\nNot for # commits';

    expect(toSkillMarkdown({ ...skill, description }).split('\n')[2]).toBe(
      'description: "Use it for \\"notes\\": a changelog.\\nNot for # commits"'
    );
  });

  it('puts each skill in a folder of its own under skills, with its files beside its SKILL.md', () => {
    const files = toSkillFolder([skill, { ...skill, name: 'code-review', files: [] }]);

    expect(files.map(({ path }) => path)).toEqual([
      'skills/release-notes/SKILL.md',
      'skills/release-notes/scripts/list.sh',
      'skills/code-review/SKILL.md'
    ]);
    expect(files[1]?.content).toBe('git log');
  });
});
