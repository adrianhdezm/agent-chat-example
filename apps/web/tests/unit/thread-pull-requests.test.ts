import { describe, expect, it } from 'vitest';

import {
  type ThreadPullRequestsState,
  noThreadPullRequests,
  threadPullRequestsReducer
} from '~/state/thread-pull-requests/thread-pull-requests.reducer';

const opened: ThreadPullRequestsState['opened'] = [
  { repository: 'api', githubName: 'acme/api', number: 7, title: 'One', url: 'https://github.com/acme/api/pull/7', state: 'ready' }
];
const shown: ThreadPullRequestsState = { threadId: 'a', opened, pushes: [], error: null };

describe('thread-pull-requests', () => {
  it('begins anew for another thread, and stays as it is for the same', () => {
    expect(threadPullRequestsReducer(shown, { type: 'thread_opened', threadId: 'b' })).toEqual({ ...noThreadPullRequests, threadId: 'b' });
    expect(threadPullRequestsReducer(shown, { type: 'thread_opened', threadId: 'a' })).toBe(shown);
  });

  it('keeps what it has when that cannot be read again, and says so', () => {
    expect(threadPullRequestsReducer(shown, { type: 'failed', error: 'No' })).toEqual({ ...shown, error: 'No' });
  });

  it('drops an answer about a thread that is no longer open', () => {
    const pullRequests = { opened: [], pushes: [], error: null };
    expect(threadPullRequestsReducer(shown, { type: 'loaded', threadId: 'b', pullRequests })).toBe(shown);
    expect(threadPullRequestsReducer(shown, { type: 'loaded', threadId: 'a', pullRequests })).toEqual({ ...shown, opened: [] });
  });
});
