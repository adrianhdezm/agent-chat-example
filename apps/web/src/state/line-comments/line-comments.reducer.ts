import type { CommentDraft, LineComment } from '~/helpers/line-comment.helper';

/** The comments on what the open thread changed that are not sent yet. */
export interface LineCommentsState {
  readonly threadId: string | null;
  /** In the order they were made. */
  readonly comments: readonly LineComment[];
  /** The one being written, if any: there is one at a time, for all files. */
  readonly draft: CommentDraft | null;
  /** Whether its lines were picked just now, so that its form takes the focus. */
  readonly isJustPicked: boolean;
}

export type LineCommentsAction =
  /** With what was kept of it. */
  | {
      readonly type: 'thread_opened';
      readonly threadId: string | null;
      readonly comments: readonly LineComment[];
      readonly draft: CommentDraft | null;
    }
  /** Another tab added, removed or sent some: these are left. */
  | { readonly type: 'changed_elsewhere'; readonly threadId: string; readonly comments: readonly LineComment[] }
  /** Lines to write a comment on. One that is being written is on these from now on. */
  | { readonly type: 'lines_picked'; readonly place: Omit<CommentDraft, 'text'> }
  | { readonly type: 'draft_edited'; readonly text: string }
  | { readonly type: 'draft_dropped' }
  /** What was being written is a comment now, with this id. */
  | { readonly type: 'draft_added'; readonly commentId: string }
  | { readonly type: 'removed'; readonly commentId: string }
  | { readonly type: 'sent' };

export const noLineComments: LineCommentsState = { threadId: null, comments: [], draft: null, isJustPicked: false };

export function lineCommentsReducer(state: LineCommentsState, action: LineCommentsAction): LineCommentsState {
  switch (action.type) {
    case 'thread_opened': {
      const { threadId, comments, draft } = action;
      return threadId === state.threadId ? state : { threadId, comments, draft, isJustPicked: false };
    }
    case 'changed_elsewhere':
      return action.threadId === state.threadId ? { ...state, comments: action.comments } : state;
    case 'lines_picked':
      return { ...state, draft: { ...action.place, text: state.draft?.text ?? '' }, isJustPicked: true };
    case 'draft_edited':
      return { ...state, draft: state.draft && { ...state.draft, text: action.text }, isJustPicked: false };
    case 'draft_dropped':
      return { ...state, draft: null };
    case 'draft_added': {
      const { draft, comments } = state;
      return draft === null
        ? state
        : { ...state, comments: [...comments, { ...draft, text: draft.text.trim(), id: action.commentId }], draft: null };
    }
    case 'removed':
      return { ...state, comments: state.comments.filter(({ id }) => id !== action.commentId) };
    case 'sent':
      return { ...state, comments: [] };
  }
}
