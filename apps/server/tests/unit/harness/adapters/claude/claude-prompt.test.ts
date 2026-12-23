import { describe, expect, it } from 'vitest';

import { claudePromptOf } from '../../../../../src/harness/adapters/claude/claude-prompt.ts';

const skills = { plugin: 'cortex', names: ['release-notes', 'code-review'] };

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
    ['without a mark right after its name', 'For v2, use /release-notes. Keep it short', '/cortex:release-notes Keep it short'],
    [
      'after a command that is none of the agent’s skills, at the start',
      '/style and then /release-notes for v2',
      '/cortex:release-notes for v2'
    ]
  ])('puts a skill called further in after the message, in a piece of its own: %s', (_case, content, calling) => {
    expect(claudePromptOf(content, skills)).toEqual({
      content: [
        { type: 'text', text: content },
        { type: 'text', text: calling }
      ],
      isAsWritten: false
    });
  });

  it.each([
    ['a message that calls none', 'Write the notes for v2', skills],
    ['a slash further in that is no skill of the agent', 'Please read /etc/hosts and /deploy', skills],
    ['a message to an agent without skills', 'Write the notes for v2', undefined]
  ])('gives %s as it was typed, for the SDK to read as it does any message', (_case, content, has) => {
    expect(claudePromptOf(content, has)).toEqual({ content, isAsWritten: false });
  });

  it.each([
    ['a command of the SDK’s own that it would answer itself', '/clear', skills],
    ['one that would change what the session runs on', '/model claude-haiku-4-5', skills],
    ['a command there is not', '  /deploy now', skills],
    ['a path', '/etc/hosts is broken', skills],
    ['the name of a skill no message can call, which is none of those it is given', '/style for the notes', skills],
    ['a command, for an agent without skills', '/compact', undefined]
  ])('has a message that starts with a slash and calls no skill taken as it is written: %s', (_case, content, has) => {
    expect(claudePromptOf(content, has)).toEqual({ content, isAsWritten: true });
  });
});
