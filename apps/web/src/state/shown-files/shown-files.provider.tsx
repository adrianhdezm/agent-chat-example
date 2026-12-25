import { type ReactNode, useEffect, useMemo, useReducer } from 'react';

import { useOpenThreadSummary } from '~/state/open-thread/open-thread.context';
import { type ShownFilesActions, ShownFilesActionsContext, ShownFilesContext } from '~/state/shown-files/shown-files.context';
import { noShownFiles, shownFilesReducer } from '~/state/shown-files/shown-files.reducer';

/** Holds which files of the open thread are looked at. None are any more once another thread is opened. */
export function ShownFilesProvider({ children }: { readonly children: ReactNode }) {
  const { threadId } = useOpenThreadSummary();
  const [state, dispatch] = useReducer(shownFilesReducer, { ...noShownFiles, threadId });

  useEffect(() => {
    dispatch({ type: 'thread_opened', threadId });
  }, [threadId]);

  const actions = useMemo<ShownFilesActions>(
    () => ({
      show: (files, { areSent }) => {
        dispatch({ type: 'shown', files, areSent });
      },
      hide: () => {
        dispatch({ type: 'hidden' });
      }
    }),
    []
  );

  return (
    <ShownFilesActionsContext value={actions}>
      <ShownFilesContext value={state}>{children}</ShownFilesContext>
    </ShownFilesActionsContext>
  );
}
