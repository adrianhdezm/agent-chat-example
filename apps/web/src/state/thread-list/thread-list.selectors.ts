import type { Thread } from '@cortex/protocol';

/** The threads whose title has the text in it, in any case; all of them without a text. */
export function searchThreads(threads: readonly Thread[], query: string): readonly Thread[] {
  const text = query.trim().toLowerCase();
  return text === '' ? threads : threads.filter(({ title }) => title.toLowerCase().includes(text));
}

/** The threads of a project; with null, those outside any. */
export function threadsIn(threads: readonly Thread[], projectId: string | null): readonly Thread[] {
  return threads.filter((thread) => thread.projectId === projectId);
}

/**
 * What the threads that are folded away are at together, as far as anyone would want to look: whether an agent works in one, or else
 * has finished unseen. None when all of them wait for the user.
 */
export function statusOfHidden(threads: readonly Thread[]): 'working' | 'finished' | null {
  return (['working', 'finished'] as const).find((wanted) => threads.some(({ status }) => status === wanted)) ?? null;
}
