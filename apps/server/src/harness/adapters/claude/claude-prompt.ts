import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';

import { skillCalls } from '../../helpers/skill-call.helper.ts';

/** The skills a session has, as Claude knows them: by the plugin they come from, which it names each of them for. */
export interface ClaudeSkills {
  readonly plugin: string;
  readonly names: readonly string[];
}

/**
 * A message as Claude is given it. One that calls a skill of the agent's, with `/name`, has Claude take the skill up itself, with
 * what follows the name as what it is asked to do with it. Claude does that for one skill a message, and only for a `/plugin:name`
 * that starts the last piece of text, so the first skill that is called goes there:
 *
 * - at the start of the message, the name is written as Claude knows it, and the message is otherwise as it was typed;
 * - further in, the message goes first, as it was typed, and the call after it, in a piece of its own.
 *
 * A bare `/name` at the start would be answered by the SDK itself, with no word to the model, as a command it has not.
 */
export function claudePromptOf(content: string, skills: ClaudeSkills | undefined): SDKUserMessage['message']['content'] {
  const [call] = skills === undefined ? [] : skillCalls(content, skills.names);
  if (skills === undefined || call === undefined) {
    return content;
  }
  const calling = `/${skills.plugin}:${call.name}${content.slice(call.end)}`;
  if (content.slice(0, call.start).trim() === '') {
    return calling;
  }
  return [
    { type: 'text', text: content },
    { type: 'text', text: calling }
  ];
}
