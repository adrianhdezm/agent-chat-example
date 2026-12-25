import { z } from 'zod';

import { t } from '~/i18n/i18n';

/** Which of the two versions of a file a line number is of: a line that was taken out has only one in the version before. */
const sideSchema = z.enum(['additions', 'deletions']);
const positionSchema = z.object({ side: sideSchema, line: z.number() });

/** Lines of a diff that follow each other, from the first to the last, as they read: each with its `+`, `-` or space. */
const linesSchema = z.object({ start: positionSchema, end: positionSchema, lines: z.array(z.string()) });

/** What the user is writing of some lines a thread changed. */
export const commentDraftSchema = linesSchema.extend({ repository: z.string(), path: z.string(), text: z.string() });

/** What the user has to say of them, until it is sent to the agent. */
export const lineCommentsSchema = z.array(commentDraftSchema.extend({ id: z.string() }));

export type LinePosition = z.infer<typeof positionSchema>;
export type DiffLines = z.infer<typeof linesSchema>;
export type CommentDraft = z.infer<typeof commentDraftSchema>;
export type LineComment = z.infer<typeof lineCommentsSchema>[number];

/** The most lines a comment repeats: the agent has the files, and only has to find the place. */
const MAX_QUOTED_LINES = 20;

interface Row {
  readonly positions: readonly LinePosition[];
  readonly text: string;
}

/** The lines of a unified diff, each with where it is in the version before, the one after, or both. */
function rowsOf(hunks: string): readonly Row[] {
  const rows: Row[] = [];
  const next = { deletions: 0, additions: 0 };
  const lines = hunks.split('\n');
  for (const text of lines) {
    const [, before, after] = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(text) ?? [];
    if (before !== undefined && after !== undefined) {
      next.deletions = Number(before);
      next.additions = Number(after);
    } else if (/^[ +-]/.test(text)) {
      // The version after first: a line that is in both goes by its number there.
      const sides = (['additions', 'deletions'] as const).filter((side) => !text.startsWith(side === 'additions' ? '-' : '+'));
      rows.push({ positions: sides.map((side) => ({ side, line: next[side] })), text });
      for (const side of sides) {
        next[side] += 1;
      }
    }
  }
  return rows;
}

/** The lines of a diff between two that were picked, in the order they are in it, whichever was picked first. None when either is not in it. */
export function linesBetween(hunks: string, one: LinePosition, other: LinePosition): DiffLines | null {
  const rows = rowsOf(hunks);
  const indexOf = ({ side, line }: LinePosition): number =>
    rows.findIndex(({ positions }) => positions.some((position) => position.side === side && position.line === line));
  const [first = -1, last = -1] = [indexOf(one), indexOf(other)].toSorted((a, b) => a - b);
  const start = rows[first]?.positions[0];
  const end = rows[last]?.positions[0];
  return start && end ? { start, end, lines: rows.slice(first, last + 1).map(({ text }) => text) } : null;
}

/** Whether the lines a comment is of are still in the diff as they were: it may have changed since. */
export function isInPlace({ start, end, lines }: DiffLines, hunks: string): boolean {
  const now = linesBetween(hunks, start, end);
  return now !== null && now.lines.join('\n') === lines.join('\n');
}

/** Where the lines are, in words: `line 3`, `lines 3 to 5`, or `line 3 before the change`. */
export function describeLines({ start, end }: Pick<DiffLines, 'start' | 'end'>): string {
  const isBefore = end.side === 'deletions';
  if (start.side !== end.side) {
    return t('comments.fromTo', { start: describeLines({ start, end: start }), end: describeLines({ start: end, end }) });
  }
  if (start.line === end.line) {
    return t(isBefore ? 'comments.lineBefore' : 'comments.line', { line: end.line });
  }
  return t(isBefore ? 'comments.linesBefore' : 'comments.lines', { start: start.line, end: end.line });
}

function toText({ repository, path, start, end, lines, text }: LineComment): string {
  const quoted = lines.slice(0, MAX_QUOTED_LINES).map((line) => `> ${line}`);
  const rest = lines.length > MAX_QUOTED_LINES ? ['> …'] : [];
  // The thread has each repository in a folder of that name.
  return [`${repository}/${path}, ${describeLines({ start, end })}:`, ...quoted, ...rest, '', text].join('\n');
}

/** The comments as one message to the agent, which reads as any other the user could have typed. */
export function toMessage(comments: readonly LineComment[]): string {
  return [t('comments.message', { count: comments.length }), ...comments.map(toText)].join('\n\n');
}
