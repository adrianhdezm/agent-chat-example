import { describe, expect, it } from 'vitest';

import { claudePromptOf } from '../../../../../src/harness/adapters/claude/claude-prompt.ts';

const skills = { plugin: 'cortex', names: ['release-notes', 'code-review'] };

describe('claude-prompt', () => {
  it.each([
    ['with what it is asked', '/release-notes for v2', '/cortex:release-notes for v2'],
    ['alone', '/release-notes', '/cortex:release-notes'],
    ['after space only', '  /release-notes\nfor v2', '/cortex:release-notes\nfor v2'],
    ['before another skill, which stays as it was typed', '/code-review then /release-notes', '/cortex:code-review then /release-notes']
  ])('names a skill called at the start as Claude knows it: %s', (_case, content, expected) => {
    expect(claudePromptOf(content, skills)).toBe(expected);
  });

  it('puts a skill called further in after the message, in a piece of its own, with what follows it', () => {
    const content = 'The tag is v2.\nPlease use /release-notes for it';

    expect(claudePromptOf(content, skills)).toEqual([
      { type: 'text', text: content },
      { type: 'text', text: '/cortex:release-notes for it' }
    ]);
  });

  it.each([
    ['a message that calls none', 'Write the notes for v2', skills],
    ['a command that is no skill of the agent', '/deploy now', skills],
    ['a path', '/etc/hosts is broken', skills],
    ['a message to an agent without skills', '/release-notes for v2', undefined]
  ])('gives %s as it was typed', (_case, content, has) => {
    expect(claudePromptOf(content, has)).toBe(content);
  });
});
