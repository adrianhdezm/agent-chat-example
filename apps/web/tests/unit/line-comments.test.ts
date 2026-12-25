import { describe, expect, it } from 'vitest';

import type { LineComment } from '~/helpers/line-comment.helper';
import { type LineCommentsAction, type LineCommentsState, lineCommentsReducer } from '~/state/line-comments/line-comments.reducer';

const commentOf = (id: string): LineComment => ({
  id,
  repository: 'api',
  path: 'a.ts',
  start: { side: 'additions', line: 1 },
  end: { side: 'additions', line: 1 },
  lines: ['+new'],
  text: id
});
const state: LineCommentsState = { threadId: 'a', comments: [commentOf('one'), commentOf('two')] };

describe('line-comments', () => {
  it('adds, removes and lets go of all of them', () => {
    const idsAfter = (action: LineCommentsAction) => lineCommentsReducer(state, action).comments.map(({ id }) => id);

    expect(idsAfter({ type: 'added', comment: commentOf('three') })).toEqual(['one', 'two', 'three']);
    expect(idsAfter({ type: 'removed', commentId: 'one' })).toEqual(['two']);
    expect(idsAfter({ type: 'sent' })).toEqual([]);
  });

  it('has those of the thread that is opened, and keeps its own when that one was open', () => {
    const comments = [commentOf('kept')];

    expect(lineCommentsReducer(state, { type: 'thread_opened', threadId: 'b', comments })).toEqual({ threadId: 'b', comments });
    expect(lineCommentsReducer(state, { type: 'thread_opened', threadId: 'a', comments })).toBe(state);
  });
});
