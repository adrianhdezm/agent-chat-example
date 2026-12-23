import { describe, expect, it } from 'vitest';

import { codexPromptOf } from '../../../../../src/harness/adapters/codex/codex-prompt.ts';

const skills = { root: '/skills/a/cortex/skills', names: ['release-notes', 'code-review'] };
const typed = (text: string) => ({ type: 'text', text, text_elements: [] });
const skill = (name: string) => ({ type: 'skill', name, path: `/skills/a/cortex/skills/${name}/SKILL.md` });

describe('codex-prompt', () => {
  it.each([
    ['at the start', '/release-notes for v2', ['release-notes']],
    ['further in', 'Please use /release-notes for v2', ['release-notes']],
    ['before a colon, which Codex would not take in the text', '/release-notes: for v2', ['release-notes']],
    ['each of several, once each', '/code-review then /release-notes, and /code-review again', ['code-review', 'release-notes']]
  ])('gives a message as it was typed, with the skill it calls beside it by its file: %s', (_case, content, called) => {
    expect(codexPromptOf(content, skills)).toEqual([typed(content), ...called.map(skill)]);
  });

  it.each([
    ['a message that calls none', 'Write the notes for v2', skills],
    ['a path, and a command that is no skill of the agent', 'Read /etc/hosts, then /deploy', skills],
    ['a message to an agent without skills', '/release-notes for v2', undefined]
  ])('gives %s as text alone', (_case, content, has) => {
    expect(codexPromptOf(content, has)).toBe(content);
  });
});
