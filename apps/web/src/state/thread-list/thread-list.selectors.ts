import type { Thread } from '@cortex/protocol';

/** The threads whose title has the text in it, in any case; all of them without a text. */
export function searchThreads(threads: readonly Thread[], query: string): readonly Thread[] {
  const text = query.trim().toLowerCase();
  return text === '' ? threads : threads.filter(({ title }) => title.toLowerCase().includes(text));
}
