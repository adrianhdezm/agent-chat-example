import { skillCalls } from '../../helpers/skill-call.helper.ts';

/**
 * A message as Codex is given it. One that calls a skill of the agent's, with `/name`, names it as Codex has a message name one,
 * `$name`: Codex then gives its model what the skill says, with the message, for each skill that is named.
 */
export function codexPromptOf(content: string, skillNames: readonly string[]): string {
  const calls = skillCalls(content, skillNames);
  // From the last one back, so that the places of those before it stay as they were found.
  return calls.reduceRight((text, { start, end, name }) => `${text.slice(0, start)}$${name}${text.slice(end)}`, content);
}
