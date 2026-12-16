import { matchPath } from 'react-router';
import { describe, expect, it } from 'vitest';

import { THREAD_PATH, pathOfThread, readThreadId } from '~/lib/thread-route';

const threadId = '6f1c2a4e-3b5d-4c7e-9f80-1a2b3c4d5e6f';

const threadAt = (path: string) => readThreadId(matchPath(THREAD_PATH, path)?.params.threadId);

describe('thread-route', () => {
  it('reads the thread back from the path it is put in', () => {
    expect(pathOfThread(threadId)).toBe(`/threads/${threadId}`);
    expect(threadAt(pathOfThread(threadId))).toBe(threadId);
  });

  it.each([
    ['no path', '/'],
    ['another path', `/settings/${threadId}`],
    ['an id that is no UUID', '/threads/plans'],
    ['more after the id', `/threads/${threadId}/messages`]
  ])('names no thread with %s', (_case, path) => {
    expect(threadAt(path)).toBeNull();
  });
});
