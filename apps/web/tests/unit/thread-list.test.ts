import { describe, expect, it } from 'vitest';

import type { Thread } from '@cortex/protocol';

import { type ThreadListAction, type ThreadListState, emptyThreadList, threadListReducer } from '~/state/thread-list/thread-list.reducer';
import { newlyFinished, searchThreads, statusOfHidden, unseenCount } from '~/state/thread-list/thread-list.selectors';

const thread = (id: string): Thread => ({
  id,
  title: id,
  projectId: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  usage: { inputTokens: 0, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 0 },
  agent: { id: 'c', name: 'Claude', harness: 'claude' },
  model: 'claude-opus-5-5',
  effort: null,
  skills: [],
  status: 'waiting'
});
const ready: ThreadListState = { status: 'ready', threads: [thread('a'), thread('b')], error: null };

describe('thread-list', () => {
  it.each<[string, ThreadListAction, string[]]>([
    ['replaces the threads with those loaded', { type: 'loaded', threads: [thread('c')] }, ['c']],
    ['shows a new thread once, though it was loaded before', { type: 'created', thread: thread('b') }, ['b', 'a']],
    ['puts a new thread first', { type: 'created', thread: thread('c') }, ['c', 'a', 'b']],
    ['drops a deleted thread', { type: 'deleted', threadId: 'a' }, ['b']]
  ])('%s', (_case, action, ids) => {
    const state = threadListReducer(ready, action);

    expect(state.threads.map(({ id }) => id)).toEqual(ids);
  });

  it('gives a renamed thread its title, where it is in the list', () => {
    const state = threadListReducer(ready, { type: 'renamed', threadId: 'b', title: 'Plans' });

    expect(state.threads).toEqual([thread('a'), { ...thread('b'), title: 'Plans' }]);
  });

  it('keeps the threads when they cannot be loaded again', () => {
    expect(threadListReducer(ready, { type: 'failed', error: 'No' })).toEqual(ready);
  });

  it('says why they could not be loaded until they are, also with a new thread', () => {
    const failed = threadListReducer(emptyThreadList, { type: 'failed', error: 'No' });

    expect(threadListReducer(failed, { type: 'created', thread: thread('a') }).error).toBe('No');
    expect(threadListReducer(failed, { type: 'loaded', threads: [] }).error).toBeNull();
  });

  it('tells a list that is still loading from one that could not be loaded and one that is empty', () => {
    const statusAfter = (action: ThreadListAction) => threadListReducer(emptyThreadList, action).status;

    expect(emptyThreadList.status).toBe('loading');
    expect(statusAfter({ type: 'failed', error: 'No' })).toBe('failed');
    expect(statusAfter({ type: 'loaded', threads: [] })).toBe('ready');
  });

  it.each([
    ['those with the text in their title, in any case', ' PLAN ', ['Release plan', 'Plans']],
    ['all of them for a blank text', '  ', ['Release plan', 'Notes', 'Plans']],
    ['none when no title has it', 'x', []]
  ])('finds %s', (_case, query, titles) => {
    const found = searchThreads([thread('Release plan'), thread('Notes'), thread('Plans')], query);

    expect(found.map(({ title }) => title)).toEqual(titles);
  });

  it.each<[string, Thread['status'][], ReturnType<typeof statusOfHidden>]>([
    ['one whose agent works before one that has finished', ['waiting', 'finished', 'working'], 'working'],
    ['one that has finished unseen', ['waiting', 'finished'], 'finished'],
    ['nothing of those that wait', ['waiting'], null],
    ['nothing of none', [], null]
  ])('says of the threads that are folded away %s', (_case, statuses, expected) => {
    expect(statusOfHidden(statuses.map((status) => ({ ...thread('a'), status })))).toBe(expected);
  });

  it('tells which threads have finished since the list before, of those that were in it', () => {
    const at = (id: string, status: Thread['status']): Thread => ({ ...thread(id), status });
    const before = [at('a', 'working'), at('b', 'finished'), at('c', 'waiting'), at('d', 'working')];
    const after = [at('a', 'finished'), at('b', 'finished'), at('c', 'finished'), at('d', 'waiting'), at('e', 'finished')];

    expect(newlyFinished(before, after).map(({ id }) => id)).toEqual(['a', 'c']);
    expect(unseenCount(after)).toBe(4);
  });
});
