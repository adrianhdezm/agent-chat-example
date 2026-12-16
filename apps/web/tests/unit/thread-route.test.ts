import { describe, expect, it } from 'vitest';

import { hashOfThread, threadIdOfHash } from '~/lib/thread-route';

const threadId = '6f1c2a4e-3b5d-4c7e-9f80-1a2b3c4d5e6f';

describe('thread-route', () => {
  it('reads the thread back from the hash it is put in', () => {
    expect(threadIdOfHash(hashOfThread(threadId))).toBe(threadId);
  });

  it.each([
    ['no hash', ''],
    ['another path', `#/settings/${threadId}`],
    ['an id that is no UUID', '#/threads/plans'],
    ['more after the id', `#/threads/${threadId}/messages`]
  ])('names no thread with %s', (_case, hash) => {
    expect(threadIdOfHash(hash)).toBeNull();
  });
});
