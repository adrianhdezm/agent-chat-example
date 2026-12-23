import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';

import { skillCalls } from '../../helpers/skill-call.helper.ts';

/** The skills a message of a session can call, as Claude knows them: by the plugin they come from, which it names each of them for. */
export interface ClaudeSkills {
  readonly plugin: string;
  readonly names: readonly string[];
}

/** A message as Claude is given it: what it says, and whether the SDK is to take it as it is written, and run no command for it. */
export interface ClaudePrompt {
  readonly content: SDKUserMessage['message']['content'];
  readonly isAsWritten: boolean;
}

/**
 * A message as Claude is given it. One that calls a skill of the agent's, with `/name`, has Claude take the skill up itself, with
 * what follows the name as what it is asked to do with it. Claude does that for one skill a message, and only for a `/plugin:name`
 * that starts the last piece of text, so the first skill that is called goes there:
 *
 * - at the start of the message, the name is written as Claude knows it, and the message is otherwise as it was typed;
 * - further in, the message goes first, as it was typed, and the call after it, in a piece of its own.
 *
 * Any other message that starts with a `/` is to be taken as it is written. The SDK has commands of its own, and would run one
 * for it: `/clear` and `/compact` it answers itself, with no word to the model, `/model` changes what the session runs on, and so
 * does the bare name of a skill no message can call. Even a path loses the model what it is told of its skills for that turn.
 */
export function claudePromptOf(content: string, skills: ClaudeSkills | undefined): ClaudePrompt {
  const [call] = skills === undefined ? [] : skillCalls(content, skills.names);
  if (skills === undefined || call === undefined) {
    return { content, isAsWritten: content.trimStart().startsWith('/') };
  }
  // What follows the name is what the skill is asked: Claude reads the name up to the next space, so a mark right after it goes.
  const calling = `/${skills.plugin}:${call.name}${content.slice(call.after)}`;
  if (content.slice(0, call.start).trim() === '') {
    return { content: calling, isAsWritten: false };
  }
  const pieces = [
    { type: 'text' as const, text: content },
    { type: 'text' as const, text: calling }
  ];
  return { content: pieces, isAsWritten: false };
}
