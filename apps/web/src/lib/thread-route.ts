import { generatePath } from 'react-router';

import { threadSchema } from '@agent-chat/protocol';

/** Where a thread is, in the URL's hash. */
export const THREAD_PATH = '/threads/:threadId';

/** The thread the URL names; null when it names none, or what it names is no id of one. */
export function readThreadId(param: string | undefined): string | null {
  return threadSchema.shape.id.safeParse(param).data ?? null;
}

export function pathOfThread(threadId: string): string {
  return generatePath(THREAD_PATH, { threadId });
}
