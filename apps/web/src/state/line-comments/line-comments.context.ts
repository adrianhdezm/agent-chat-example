import type { CommentDraft } from '~/helpers/line-comment.helper';
import { createStateContext } from '~/state/create-state-context';
import type { LineCommentsState } from '~/state/line-comments/line-comments.reducer';

/** What changes the comments. The same functions for as long as the provider is there. */
export interface LineCommentsActions {
  /** Begins a comment on these lines, or has the one being written be on them. */
  readonly pickLines: (place: Omit<CommentDraft, 'text'>) => void;
  readonly editDraft: (text: string) => void;
  readonly dropDraft: () => void;
  /** Makes a comment of what is being written. */
  readonly addDraft: () => void;
  readonly remove: (commentId: string) => void;
  /** Lets go of all of them, once they are sent, but not of what is being written. */
  readonly clear: () => void;
}

/** The comments on what the open thread changed, from the nearest `LineCommentsProvider`. */
export const [LineCommentsContext, useLineComments] = createStateContext<LineCommentsState>('useLineComments', 'LineCommentsProvider');

/** What changes them, from the same provider. */
export const [LineCommentsActionsContext, useLineCommentsActions] = createStateContext<LineCommentsActions>(
  'useLineCommentsActions',
  'LineCommentsProvider'
);
