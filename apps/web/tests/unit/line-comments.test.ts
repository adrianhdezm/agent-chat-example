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
const { id: _id, text: _text, ...place } = commentOf('');
const state: LineCommentsState = {
  threadId: 'a',
  comments: [commentOf('one'), commentOf('two')],
  draft: { ...place, text: ' three ' },
  isJustPicked: false
};

describe('line-comments', () => {
  it('adds, removes and lets go of all of them', () => {
    const idsAfter = (action: LineCommentsAction) => lineCommentsReducer(state, action).comments.map(({ id }) => id);

    expect(idsAfter({ type: 'draft_added', commentId: 'three' })).toEqual(['one', 'two', 'three']);
    expect(idsAfter({ type: 'removed', commentId: 'one' })).toEqual(['two']);
    expect(idsAfter({ type: 'sent' })).toEqual([]);
  });

  it('has those of the thread that is opened, and keeps its own when that one was open', () => {
    const comments = [commentOf('kept')];

    expect(lineCommentsReducer(state, { type: 'thread_opened', threadId: 'b', comments, draft: null })).toEqual({
      threadId: 'b',
      comments,
      draft: null,
      isJustPicked: false
    });
    expect(lineCommentsReducer(state, { type: 'thread_opened', threadId: 'a', comments, draft: null })).toBe(state);
  });

  it('makes a comment of what was written, trimmed, and is done writing', () => {
    const { comments, draft } = lineCommentsReducer(state, { type: 'draft_added', commentId: 'three' });

    expect(comments.at(-1)).toEqual({ ...commentOf('three'), text: 'three' });
    expect(draft).toBeNull();
  });

  it('keeps what is written when other lines are picked, and when another tab changes the comments of the thread', () => {
    const end = { side: 'additions', line: 9 } as const;
    const picked = lineCommentsReducer(state, { type: 'lines_picked', place: { ...place, end } });
    const changed = lineCommentsReducer(picked, { type: 'changed_elsewhere', threadId: 'a', comments: [] });

    expect(changed).toMatchObject({ comments: [], draft: { end, text: ' three ' } });
    expect(lineCommentsReducer(state, { type: 'changed_elsewhere', threadId: 'b', comments: [] })).toBe(state);
  });
});
