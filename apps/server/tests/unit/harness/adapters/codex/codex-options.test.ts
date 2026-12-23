import { describe, expect, it } from 'vitest';

import { codexOptionsIn } from '../../../../../src/harness/adapters/codex/codex-options.ts';

const profile = { model: null, effort: null, instructions: 'Be brief.', skills: [] };
const optionsOf = (changes: Partial<Parameters<typeof codexOptionsIn>[2]>, skillsFolder?: string) =>
  codexOptionsIn({ cwd: '/app/data/workspace/a', skillsFolder }, { home: '/app/data/codex' }, { ...profile, ...changes });

describe('codex-options', () => {
  it.each([
    ['the one the agent asks for', 'gpt-6.2-sol', 'max', 'max'],
    ['the model’s own when the agent asks for none', 'gpt-6-sol', null, 'medium'],
    ['that of the default model, for an agent that names no model', null, null, 'low']
  ] as const)('asks its model for an effort, as a setting of the session: %s', (_case, model, effort, expected) => {
    expect(optionsOf({ model, effort }).config).toMatchObject({ model_reasoning_effort: expected });
  });

  it('says nothing of skills to an agent without any', () => {
    expect(optionsOf({}).developerInstructions).toBe('Be brief.');
    expect(optionsOf({})).not.toHaveProperty('skillRoots');
    expect(optionsOf({}, '/app/skills/a/cortex')).not.toHaveProperty('skillRoots');
  });

  it('gives Codex the folder of the skills, and tells the agent of each after its instructions: its name, when to use it, and its file', () => {
    const skills = [
      { name: 'release-notes', description: 'Writes release notes.' },
      { name: 'code-review', description: 'Reviews a diff.' }
    ];

    const { skillRoots, developerInstructions = '' } = optionsOf({ skills }, '/app/skills/a/cortex');

    expect(skillRoots).toEqual(['/app/skills/a/cortex/skills']);
    expect(developerInstructions).toMatch(/^Be brief\.\n\n## Skills\n/);
    expect(developerInstructions.split('\n').slice(-2)).toEqual([
      '- release-notes: Writes release notes. (file: /app/skills/a/cortex/skills/release-notes/SKILL.md)',
      '- code-review: Reviews a diff. (file: /app/skills/a/cortex/skills/code-review/SKILL.md)'
    ]);
  });

  it('leaves Codex’s own list of skills off, with or without skills, so that the machine’s are not told of', () => {
    const skills = [{ name: 'release-notes', description: 'Writes release notes.' }];

    expect(optionsOf({}).config).toMatchObject({ skills: { include_instructions: false } });
    expect(optionsOf({ skills }, '/app/skills/a/cortex').config).toMatchObject({ skills: { include_instructions: false } });
  });
});
