import path from 'node:path';

import type { QueryInput } from '@cortex/codex-agent';

import { skillCalls } from '../../helpers/skill-call.helper.ts';

/** The skills a message of a session can call: their names, and the folder Codex was given, where each has a folder of its own. */
export interface CodexSkills {
  readonly root: string;
  readonly names: readonly string[];
}

/**
 * A message as Codex is given it. One that calls skills of the agent's, with `/name`, goes as it was typed, with each skill it
 * calls beside it, by its name and its file: Codex then gives its model what the skill says, with the message.
 *
 * Codex also takes a `$name` in the text for one, and not when a colon follows the name, which is how it tells a skill of a plugin
 * from the plugin. So nothing is written into the text for it to read.
 */
export function codexPromptOf(content: string, skills: CodexSkills | undefined): QueryInput {
  const calls = skills === undefined ? [] : skillCalls(content, skills.names);
  if (skills === undefined || calls.length === 0) {
    return content;
  }
  const called = [...new Set(calls.map(({ name }) => name))];
  return [
    { type: 'text', text: content, text_elements: [] },
    ...called.map((name) => ({ type: 'skill' as const, name, path: path.join(skills.root, name, 'SKILL.md') }))
  ];
}
