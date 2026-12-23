/** Where a message calls a skill: the `/name` in it, from its `/` to the end of the name. */
export interface SkillCall {
  readonly name: string;
  readonly start: number;
  readonly end: number;
}

/** A `/` and what a skill's name is made of, as a word of its own, which the mark that ends a sentence or a clause may follow. */
const SLASH_NAME = /(?<=^|\s)\/([a-z0-9]+(?:-[a-z0-9]+)*)(?=[.,;:!?)]*(?:\s|$))/g;

/**
 * The skills a message calls, in the order it does: each `/name` that is a word of its own and names a skill the agent has. Any
 * other word with a `/`, as a path or a file, is what it was typed as.
 */
export function skillCalls(content: string, names: readonly string[]): SkillCall[] {
  return [...content.matchAll(SLASH_NAME)].flatMap((match) => {
    const [whole, name = ''] = match;
    return names.includes(name) ? [{ name, start: match.index, end: match.index + whole.length }] : [];
  });
}
