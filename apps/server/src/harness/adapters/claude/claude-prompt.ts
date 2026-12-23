import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';

import { skillCalls } from '../../helpers/skill-call.helper.ts';

/** The skills a session has, as Claude knows them: by the plugin they come from, which it names each of them for. */
export interface ClaudeSkills {
  readonly plugin: string;
  /** Those a message can call. */
  readonly names: readonly string[];
  /** Those that are the agent's alone to take up. */
  readonly agentOnly: readonly string[];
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
 * A bare `/name` of a skill at the start would be answered by the SDK itself, with no word to the model, as a command it has not.
 * So a message that starts with the name of a skill no message can call, and calls none, is to be taken as it is written: the
 * model reads it, and may take the skill up itself.
 */
export function claudePromptOf(content: string, skills: ClaudeSkills | undefined): ClaudePrompt {
  if (skills === undefined) {
    return { content, isAsWritten: false };
  }
  const [call] = skillCalls(content, skills.names);
  if (call === undefined) {
    const [named] = skillCalls(content, skills.agentOnly);
    return { content, isAsWritten: named !== undefined && content.slice(0, named.start).trim() === '' };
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
