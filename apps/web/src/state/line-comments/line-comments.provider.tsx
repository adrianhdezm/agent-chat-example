import { type ReactNode, useEffect, useMemo, useReducer } from 'react';

import { keepComments, readComments } from '~/helpers/thread-store.helper';
import { type LineCommentsActions, LineCommentsActionsContext, LineCommentsContext } from '~/state/line-comments/line-comments.context';
import { lineCommentsReducer, noLineComments } from '~/state/line-comments/line-comments.reducer';
import { useOpenThreadSummary } from '~/state/open-thread/open-thread.context';

/** Holds the comments on what the open thread changed until they are sent. The browser keeps those of each thread, as it does its draft. */
export function LineCommentsProvider({ children }: { readonly children: ReactNode }) {
  const [state, dispatch] = useReducer(lineCommentsReducer, noLineComments);
  const { threadId } = useOpenThreadSummary();

  useEffect(() => {
    dispatch({ type: 'thread_opened', threadId, comments: threadId === null ? [] : readComments(threadId) });
  }, [threadId]);

  useEffect(() => {
    if (state.threadId !== null) {
      keepComments(state.threadId, state.comments);
    }
  }, [state]);

  const actions = useMemo(
    (): LineCommentsActions => ({
      add: (comment) => {
        dispatch({ type: 'added', comment: { ...comment, id: crypto.randomUUID() } });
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
