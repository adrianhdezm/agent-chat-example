import { type ReactNode, useCallback, useEffect, useMemo, useReducer, useRef } from 'react';

import { type ActionResult, failed, succeeded } from '~/lib/action-result';
import { ThreadService } from '~/services/thread.service';
import { useOpenThreadSummary } from '~/state/open-thread/open-thread.context';
import { useServerEvent } from '~/state/server-connection/server-connection.context';
import { ThreadChangesActionsContext, ThreadChangesContext } from '~/state/thread-changes/thread-changes.context';
import { usePullRequestActions } from '~/state/thread-changes/thread-changes.pull-requests';
import { noThreadChanges, threadChangesReducer } from '~/state/thread-changes/thread-changes.reducer';
import { useThreadList } from '~/state/thread-list/thread-list.context';

const threadService = new ThreadService();

/** Holds what the open thread changed in its repositories. It is read as the thread is opened, after each of its turns and as it is shown. */
export function ThreadChangesProvider({ children }: { readonly children: ReactNode }) {
  const [state, dispatch] = useReducer(threadChangesReducer, noThreadChanges);
  const { threadId: openThreadId, isConnected } = useOpenThreadSummary();
  const { threads } = useThreadList();
  // Only a thread of a project has repositories.
  const isOfProject = threads.some(({ id, projectId }) => id === openThreadId && projectId !== null);
  const threadId = isOfProject ? openThreadId : null;
  const lastRef = useRef(0);

  const refresh = useCallback(async (): Promise<ActionResult> => {
    if (threadId === null) {
      return succeeded();
    }
    lastRef.current += 1;
    const id = lastRef.current;
    try {
      const diffs = await threadService.diff(threadId);
      // Of several asked for, the last counts.
      if (id === lastRef.current) {
        dispatch({ type: 'loaded', threadId, diffs });
      }
      return succeeded();
    } catch (err) {
      console.error('Could not read the changes', err);
      if (id === lastRef.current) {
        dispatch({ type: 'failed', threadId });
      }
      return failed('Could not read the changes');
    }
  }, [threadId]);

  // Also after a reconnect: a turn may have ended meanwhile.
  useEffect(() => {
    dispatch({ type: 'thread_opened', threadId });
    if (isConnected) {
      void refresh();
    }
  }, [threadId, isConnected, refresh]);

  useServerEvent((event) => {
    if (event.type === 'turn_ended' && event.threadId === threadId) {
      void refresh();
    }
  });

  const pullRequests = usePullRequestActions(threadId, refresh);
  const actions = useMemo(
    () => ({
      refresh,
      ...pullRequests,
      show: () => {
        dispatch({ type: 'shown', isShown: true });
        void refresh();
      },
      hide: () => {
        dispatch({ type: 'shown', isShown: false });
      }
    }),
    [refresh, pullRequests]
  );

  return (
    <ThreadChangesActionsContext value={actions}>
      <ThreadChangesContext value={state}>{children}</ThreadChangesContext>
    </ThreadChangesActionsContext>
  );
}
