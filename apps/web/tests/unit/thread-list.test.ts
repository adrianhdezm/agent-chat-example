import { describe, expect, it } from 'vitest';

import type { Thread } from '@agent-chat/shared';

import { type ThreadListAction, type ThreadListState, threadListReducer } from '~/lib/thread-list';

const thread = (id: string): Thread => ({ id, title: id, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' });
const failed: ThreadListState = { threads: [thread('a'), thread('b')], error: 'Could not load the threads' };

describe('thread-list', () => {
  it.each<[string, ThreadListAction, string[]]>([
    ['replaces the threads with those loaded', { type: 'loaded', threads: [thread('c')] }, ['c']],
    ['puts a new thread first', { type: 'created', thread: thread('c') }, ['c', 'a', 'b']],
    ['drops a deleted thread', { type: 'deleted', threadId: 'a' }, ['b']]
  ])('%s, and clears the last error', (_case, action, ids) => {
    const state = threadListReducer(failed, action);

    expect(state.threads.map(({ id }) => id)).toEqual(ids);
    expect(state.error).toBeNull();
  });

  it('keeps the threads when a request fails', () => {
    const state = threadListReducer({ ...failed, error: null }, { type: 'failed', error: 'No' });

    expect(state).toEqual({ ...failed, error: 'No' });
  });
});
