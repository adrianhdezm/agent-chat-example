import { threadSchema } from '@agent-chat/protocol';

const PREFIX = '#/threads/';

/** The thread a URL's hash names, as `#/threads/<id>`; null for any other hash. */
export function threadIdOfHash(hash: string): string | null {
  if (!hash.startsWith(PREFIX)) {
    return null;
  }
  const parsed = threadSchema.shape.id.safeParse(hash.slice(PREFIX.length));
  return parsed.success ? parsed.data : null;
}

export function hashOfThread(threadId: string): string {
  return `${PREFIX}${threadId}`;
}
