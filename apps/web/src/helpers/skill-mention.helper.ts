import type { ThreadSkill } from '@cortex/protocol';

/** A skill's name as it is being typed in a message: where its `/` is, and what was typed of the name since. */
export interface SkillMention {
  readonly start: number;
  readonly query: string;
}

/**
 * The name being typed at the caret, when there is one: a `/` that starts a word, with only what a name is made of between it and
 * the caret. A path, which has more than one `/`, is none.
 */
export function mentionAt(text: string, caret: number): SkillMention | null {
  const [, query] = /(?:^|\s)\/([a-z0-9-]*)$/.exec(text.slice(0, caret)) ?? [];
  return query === undefined ? null : { start: caret - query.length - 1, query };
}

/** The skills whose name what was typed is in, in the order given: those that begin with it first. */
export function matchSkills(skills: readonly ThreadSkill[], query: string): ThreadSkill[] {
  const beginning = skills.filter(({ name }) => name.startsWith(query));
  const holding = skills.filter(({ name }) => !name.startsWith(query) && name.includes(query));
  return [...beginning, ...holding];
}

/**
 * The text with the skill called where its name was being typed, and where the caret goes then: after the name and one space, ready
 * for what the skill is asked. What was left of the word behind the caret goes too.
 */
export function callSkill(text: string, caret: number, { start }: SkillMention, name: string): { text: string; caret: number } {
  const called = `${text.slice(0, start)}/${name} `;
  const rest = text
    .slice(caret)
    .replace(/^[a-z0-9-]*/, '')
    .replace(/^ /, '');
  return { text: `${called}${rest}`, caret: called.length };
}
