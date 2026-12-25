/**
 * Where a message calls a skill: the `/name` in it, from its `/` to the end of the name, and where what follows it begins, which
 * is past the mark that ends a clause when one comes right after the name, as in `/release-notes: for v2`.
 */
export interface SkillCall {
  readonly name: string;
  readonly start: number;
  readonly end: number;
  readonly after: number;
}

/** A `/` and what a skill's name is made of, as a word of its own, which the mark that ends a sentence or a clause may follow. */
const SLASH_NAME = /(?<=^|\s)\/([a-z0-9]+(?:-[a-z0-9]+)*)([.,;:!?)]*)(?=\s|$)/g;

/**
 * The skills a message calls, in the order it does: each `/name` that is a word of its own and names a skill the agent has. Any
 * other word with a `/`, as a path or a file, is what it was typed as. So is one on a line that quotes, which starts with a `>`: the
 * lines of a file that a comment is of come that way.
 */
export function skillCalls(content: string, names: readonly string[]): SkillCall[] {
  return [...content.matchAll(SLASH_NAME)].flatMap((match) => {
    const [, name = '', marks = ''] = match;
    const end = match.index + name.length + 1;
    const isQuoted = content.startsWith('>', content.lastIndexOf('\n', match.index) + 1);
    return names.includes(name) && !isQuoted ? [{ name, start: match.index, end, after: end + marks.length }] : [];
  });
}
