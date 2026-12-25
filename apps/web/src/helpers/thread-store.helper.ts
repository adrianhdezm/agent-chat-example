import { z } from 'zod';

import { type ThreadFile, threadFileSchema } from '@cortex/protocol';

import { type CommentDraft, type LineComment, commentDraftSchema, lineCommentsSchema } from '~/helpers/line-comment.helper';
import { readStored, store, storedKeys, watchStored } from '~/lib/browser-store';

const PREFIX = 'cortex.thread.';

const draftKey = (threadId: string): string => `${PREFIX}${threadId}.draft`;
const draftFilesKey = (threadId: string): string => `${PREFIX}${threadId}.draft-files`;
const commentsKey = (threadId: string): string => `${PREFIX}${threadId}.comments`;
const commentDraftKey = (threadId: string): string => `${PREFIX}${threadId}.comment-draft`;

/** What is kept under the key, when it is still of the shape it should have. */
function readParsed<T>(key: string, schema: z.ZodType<T>): T | null {
  const kept = readStored(key);
  if (kept === null) {
    return null;
  }
  try {
    return schema.parse(JSON.parse(kept));
  } catch (err) {
    console.warn('What was kept of a thread could not be read', err);
    return null;
  }
}

/** What was being written in a thread, and the files that were to go with it, which the server has. */
export interface KeptDraft {
  readonly text: string;
  readonly files: readonly ThreadFile[];
}

/** What was being written in a thread when it was last left, in this browser; an empty text and no files when nothing was. */
export function readDraft(threadId: string): KeptDraft {
  return { text: readStored(draftKey(threadId)) ?? '', files: readParsed(draftFilesKey(threadId), z.array(threadFileSchema)) ?? [] };
}

/** Keeps what is being written in a thread, in this browser alone. A blank text is none. */
export function keepDraft(threadId: string, { text, files }: KeptDraft): void {
  store(draftKey(threadId), text.trim() === '' ? null : text);
  store(draftFilesKey(threadId), files.length === 0 ? null : JSON.stringify(files));
}

/** The comments on what a thread changed that were not sent yet, in this browser. */
export function readComments(threadId: string): readonly LineComment[] {
  return readParsed(commentsKey(threadId), lineCommentsSchema) ?? [];
}

/** Keeps those that are not sent yet, in this browser alone. */
export function keepComments(threadId: string, comments: readonly LineComment[]): void {
  store(commentsKey(threadId), comments.length === 0 ? null : JSON.stringify(comments));
}

/** Calls `onChange` each time another tab adds a comment on the thread, removes one or sends them. What it gives ends that. */
export function watchComments(threadId: string, onChange: () => void): () => void {
  return watchStored(commentsKey(threadId), onChange);
}

/** The comment that was being written on what a thread changed. */
export function readCommentDraft(threadId: string): CommentDraft | null {
  return readParsed(commentDraftKey(threadId), commentDraftSchema);
}

/** Keeps it, in this browser alone. A blank one is none. */
export function keepCommentDraft(threadId: string, draft: CommentDraft | null): void {
  store(commentDraftKey(threadId), draft === null || draft.text.trim() === '' ? null : JSON.stringify(draft));
}

/** Lets go of what is kept of every thread but these: the others were deleted, here or elsewhere. */
export function keepOnlyThreads(threadIds: readonly string[]): void {
  const gone = storedKeys(PREFIX).filter((key) => !threadIds.some((id) => key.startsWith(`${PREFIX}${id}.`)));
  for (const key of gone) {
    store(key, null);
  }
}
