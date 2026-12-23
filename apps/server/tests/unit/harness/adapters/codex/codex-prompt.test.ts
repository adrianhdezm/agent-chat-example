import { describe, expect, it } from 'vitest';

import { codexPromptOf } from '../../../../../src/harness/adapters/codex/codex-prompt.ts';

const names = ['release-notes', 'code-review'];

describe('codex-prompt', () => {
  it.each([
    ['at the start', '/release-notes for v2', '$release-notes for v2'],
    ['further in', 'Please use /release-notes for v2', 'Please use $release-notes for v2'],
    ['each of several', '/code-review then /release-notes', '$code-review then $release-notes']
  ])('names a skill that is called as Codex has a message name one: %s', (_case, content, expected) => {
    expect(codexPromptOf(content, names)).toBe(expected);
  });

  it.each([
    ['a message that calls none', 'Write the notes for v2', names],
    ['a path, and a command that is no skill of the agent', 'Read /etc/hosts, then /deploy', names],
    ['a message to an agent without skills', '/release-notes for v2', []]
  ])('gives %s as it was typed', (_case, content, has) => {
    expect(codexPromptOf(content, has)).toBe(content);
  });
});
