import type { LineComment } from '~/helpers/line-comment.helper';

/** The comments on what the open thread changed that are not sent yet. */
export interface LineCommentsState {
  readonly threadId: string | null;
  /** In the order they were made. */
  readonly comments: readonly LineComment[];
}

export type LineCommentsAction =
  /** With those that were kept of it. */
  | { readonly type: 'thread_opened'; readonly threadId: string | null; readonly comments: readonly LineComment[] }
  | { readonly type: 'added'; readonly comment: LineComment }
  | { readonly type: 'removed'; readonly commentId: string }
  | { readonly type: 'sent' };

export const noLineComments: LineCommentsState = { threadId: null, comments: [] };

export function lineCommentsReducer(state: LineCommentsState, action: LineCommentsAction): LineCommentsState {
  switch (action.type) {
    case 'thread_opened':
      return action.threadId === state.threadId ? state : { threadId: action.threadId, comments: action.comments };
    case 'added':
      return { ...state, comments: [...state.comments, action.comment] };
    case 'removed':
      return { ...state, comments: state.comments.filter(({ id }) => id !== action.commentId) };
    case 'sent':
      return { ...state, comments: [] };
  }
}
