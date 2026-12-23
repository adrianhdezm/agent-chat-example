import { describe, expect, it } from 'vitest';

import { claudePromptOf } from '../../../../../src/harness/adapters/claude/claude-prompt.ts';

const skills = { plugin: 'cortex', names: ['release-notes', 'code-review'], agentOnly: ['style'] };

describe('claude-prompt', () => {
  it.each([
    ['with what it is asked', '/release-notes for v2', '/cortex:release-notes for v2'],
    ['alone', '/release-notes', '/cortex:release-notes'],
    ['after space only', '  /release-notes\nfor v2', '/cortex:release-notes\nfor v2'],
    [
      'without a mark right after its name, which Claude would take for a part of it',
      '/release-notes: for v2',
      '/cortex:release-notes for v2'
    ],
    ['alone before a mark', '/release-notes?', '/cortex:release-notes'],
    ['before another skill, which stays as it was typed', '/code-review then /release-notes', '/cortex:code-review then /release-notes']
  ])('names a skill called at the start as Claude knows it: %s', (_case, content, expected) => {
    expect(claudePromptOf(content, skills)).toEqual({ content: expected, isAsWritten: false });
  });

  it.each([
    ['with what follows it', 'The tag is v2.\nPlease use /release-notes for it', '/cortex:release-notes for it'],
    ['without a mark right after its name', 'For v2, use /release-notes. Keep it short', '/cortex:release-notes Keep it short']
  ])('puts a skill called further in after the message, in a piece of its own: %s', (_case, content, calling) => {
    expect(claudePromptOf(content, skills).content).toEqual([
      { type: 'text', text: content },
      { type: 'text', text: calling }
    ]);
  });

  it.each([
    ['a message that calls none', 'Write the notes for v2', skills],
    ['a command that is no skill of the agent', '/deploy now', skills],
    ['a path', '/etc/hosts is broken', skills],
    ['a skill only the agent takes up, named further in', 'Please follow /style here', skills],
    ['a message to an agent without skills', '/release-notes for v2', undefined]
  ])('gives %s as it was typed', (_case, content, has) => {
    expect(claudePromptOf(content, has)).toEqual({ content, isAsWritten: false });
  });

  it.each([
    ['alone', '/style'],
    ['with more after it', '  /style for the notes']
  ])('has a message that starts with a skill only the agent takes up taken as it is written, which calls nothing: %s', (_case, content) => {
    expect(claudePromptOf(content, skills)).toEqual({ content, isAsWritten: true });
  });

  it('calls a skill that can be called in a message that starts with one that cannot', () => {
    const content = '/style and then /release-notes for v2';

    expect(claudePromptOf(content, skills)).toEqual({
      content: [
        { type: 'text', text: content },
        { type: 'text', text: '/cortex:release-notes for v2' }
      ],
      isAsWritten: false
    });
  });
});
