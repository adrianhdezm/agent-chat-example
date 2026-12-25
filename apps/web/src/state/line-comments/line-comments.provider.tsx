import { type ReactNode, useEffect, useMemo, useReducer } from 'react';

import { keepCommentDraft, keepComments, readCommentDraft, readComments, watchComments } from '~/helpers/thread-store.helper';
import { type LineCommentsActions, LineCommentsActionsContext, LineCommentsContext } from '~/state/line-comments/line-comments.context';
import { lineCommentsReducer, noLineComments } from '~/state/line-comments/line-comments.reducer';
import { useOpenThreadSummary } from '~/state/open-thread/open-thread.context';

/**
 * Holds the comments on what the open thread changed until they are sent. The browser keeps those of each thread, as it does its draft,
 * and its tabs share them: sent from one, they are not there to be sent again from another.
 */
export function LineCommentsProvider({ children }: { readonly children: ReactNode }) {
  const [state, dispatch] = useReducer(lineCommentsReducer, noLineComments);
  const { threadId } = useOpenThreadSummary();
  const { threadId: ownThreadId, comments, draft } = state;

  useEffect(() => {
    if (threadId === null) {
      dispatch({ type: 'thread_opened', threadId, comments: [], draft: null });
      return undefined;
    }
    dispatch({ type: 'thread_opened', threadId, comments: readComments(threadId), draft: readCommentDraft(threadId) });
    return watchComments(threadId, () => {
      dispatch({ type: 'changed_elsewhere', threadId, comments: readComments(threadId) });
    });
  }, [threadId]);

  useEffect(() => {
    if (ownThreadId !== null) {
      keepComments(ownThreadId, comments);
    }
  }, [ownThreadId, comments]);

  useEffect(() => {
    if (ownThreadId !== null) {
      keepCommentDraft(ownThreadId, draft);
    }
  }, [ownThreadId, draft]);

  const actions = useMemo(
    (): LineCommentsActions => ({
      pickLines: (place) => {
        dispatch({ type: 'lines_picked', place });
      },
      editDraft: (text) => {
        dispatch({ type: 'draft_edited', text });
      },
      dropDraft: () => {
        dispatch({ type: 'draft_dropped' });
      },
      addDraft: () => {
        dispatch({ type: 'draft_added', commentId: crypto.randomUUID() });
      },
      remove: (commentId) => {
        dispatch({ type: 'removed', commentId });
      },
      clear: () => {
        dispatch({ type: 'sent' });
      }
    }),
    []
  );

  return (
    <LineCommentsActionsContext value={actions}>
      <LineCommentsContext value={state}>{children}</LineCommentsContext>
    </LineCommentsActionsContext>
  );
}
