import { type LineComment, lineCommentsSchema } from '~/helpers/line-comment.helper';
import { readStored, store, storedKeys } from '~/lib/browser-store';

const PREFIX = 'cortex.thread.';

const draftKey = (threadId: string): string => `${PREFIX}${threadId}.draft`;
const commentsKey = (threadId: string): string => `${PREFIX}${threadId}.comments`;

/** What was being written in a thread when it was last left, in this browser; an empty text when nothing was. */
export function readDraft(threadId: string): string {
  return readStored(draftKey(threadId)) ?? '';
}

/** Keeps what is being written in a thread, in this browser alone. A blank draft is none. */
export function keepDraft(threadId: string, text: string): void {
  store(draftKey(threadId), text.trim() === '' ? null : text);
}

/** The comments on what a thread changed that were not sent yet, in this browser. */
export function readComments(threadId: string): readonly LineComment[] {
  try {
    return lineCommentsSchema.parse(JSON.parse(readStored(commentsKey(threadId)) ?? '[]'));
  } catch (err) {
    console.warn('The comments that were kept could not be read', err);
    return [];
  }
}

/** Keeps those that are not sent yet, in this browser alone. */
export function keepComments(threadId: string, comments: readonly LineComment[]): void {
  store(commentsKey(threadId), comments.length === 0 ? null : JSON.stringify(comments));
}

/** Lets go of what is kept of every thread but these: the others were deleted, here or elsewhere. */
export function keepOnlyThreads(threadIds: readonly string[]): void {
  const gone = storedKeys(PREFIX).filter((key) => !threadIds.some((id) => key.startsWith(`${PREFIX}${id}.`)));
  for (const key of gone) {
    store(key, null);
  }
}
