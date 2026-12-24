import { describe, expect, it } from 'vitest';

import { type ThreadChangesState, noThreadChanges, threadChangesReducer } from '~/state/thread-changes/thread-changes.reducer';

import { changedFileOf, repositoryDiffOf } from '../utils/stub-api';

const diffs = [repositoryDiffOf('api', [changedFileOf('a.ts')])];
const shown: ThreadChangesState = { threadId: 'a', status: 'ready', diffs, isShown: true };

describe('thread-changes', () => {
  it('begins anew for another thread, and stays as it is for the same', () => {
    expect(threadChangesReducer(shown, { type: 'thread_opened', threadId: 'b' })).toEqual({ ...noThreadChanges, threadId: 'b' });
    expect(threadChangesReducer(shown, { type: 'thread_opened', threadId: 'a' })).toBe(shown);
  });

  it('keeps what it has when that cannot be read again', () => {
    expect(threadChangesReducer(shown, { type: 'failed', threadId: 'a' })).toEqual({ ...shown, status: 'failed' });
  });

  it('drops an answer about a thread that is no longer open', () => {
    expect(threadChangesReducer(shown, { type: 'loaded', threadId: 'b', diffs: [] })).toBe(shown);
    expect(threadChangesReducer(shown, { type: 'failed', threadId: 'b' })).toBe(shown);
  });
});
