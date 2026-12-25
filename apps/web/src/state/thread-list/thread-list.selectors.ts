import type { Thread } from '@cortex/protocol';

/** The threads whose title has the text in it, in any case; all of them without a text. */
export function searchThreads(threads: readonly Thread[], query: string): readonly Thread[] {
  const text = query.trim().toLowerCase();
  return text === '' ? threads : threads.filter(({ title }) => title.toLowerCase().includes(text));
}

/** How many threads have an agent that finished while nobody looked. */
export function unseenCount(threads: readonly Thread[]): number {
  return threads.filter(({ status }) => status === 'finished').length;
}

/** The threads whose agent finished unseen since the list was `before`. One that was not in it says nothing: the list may be the first. */
export function newlyFinished(before: readonly Thread[], threads: readonly Thread[]): readonly Thread[] {
  const statuses = new Map(before.map(({ id, status }) => [id, status]));
  return threads.filter(({ id, status }) => status === 'finished' && statuses.has(id) && statuses.get(id) !== 'finished');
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
