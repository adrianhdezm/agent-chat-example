import { readStored, store, storedKeys } from '~/lib/browser-store';

const PREFIX = 'cortex.draft.';

/** What was being written in a thread when it was last left, in this browser; an empty text when nothing was. */
export function readDraft(threadId: string): string {
  return readStored(PREFIX + threadId) ?? '';
}

/** Keeps what is being written in a thread, in this browser alone. A blank draft is none. */
export function keepDraft(threadId: string, text: string): void {
  store(PREFIX + threadId, text.trim() === '' ? null : text);
}

/** Lets go of the drafts of every thread but these: the others were deleted, here or elsewhere. */
export function keepOnlyDraftsOf(threadIds: readonly string[]): void {
  const kept = new Set(threadIds.map((id) => PREFIX + id));
  const gone = storedKeys(PREFIX).filter((key) => !kept.has(key));
  for (const key of gone) {
    store(key, null);
  }
}
