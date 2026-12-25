import { type ReactNode, useCallback, useEffect, useMemo, useReducer } from 'react';

import type { PullRequestPush } from '@cortex/protocol';

import { t } from '~/i18n/i18n';
import { type ActionResult, failed, succeeded } from '~/lib/action-result';
import { showError } from '~/lib/error-toast';
import { reasonOf } from '~/lib/http-error';
import { ThreadService } from '~/services/thread.service';
import { useOpenThreadSummary } from '~/state/open-thread/open-thread.context';
import { useServerEvent } from '~/state/server-connection/server-connection.context';
import { useThreadList } from '~/state/thread-list/thread-list.context';
import { ThreadPullRequestsActionsContext, ThreadPullRequestsContext } from '~/state/thread-pull-requests/thread-pull-requests.context';
import { noThreadPullRequests, threadPullRequestsReducer } from '~/state/thread-pull-requests/thread-pull-requests.reducer';
import { useListRefresh } from '~/state/use-list-refresh';

const threadService = new ThreadService();

/**
 * Holds the pull requests of the open thread. They are read as the thread is opened, after each of its turns, and as the user comes back to
 * the page, as they may have merged one on GitHub.
 */
export function ThreadPullRequestsProvider({ children }: { readonly children: ReactNode }) {
  const [state, dispatch] = useReducer(threadPullRequestsReducer, noThreadPullRequests);
  const { threadId: openThreadId, isConnected } = useOpenThreadSummary();
  const { threads } = useThreadList();
  // Only a thread of a project has repositories.
  const isOfProject = threads.some(({ id, projectId }) => id === openThreadId && projectId !== null);
  const threadId = isOfProject ? openThreadId : null;

  const load = useCallback(async () => {
    const pullRequests = threadId === null ? noThreadPullRequests : await threadService.listPullRequests(threadId);
    return { type: 'loaded' as const, threadId, pullRequests };
  }, [threadId]);
  const { refresh } = useListRefresh(load, dispatch, t('pullRequests.loadError'));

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

  useEffect(() => {
    const refreshShown = (): void => {
      if (document.visibilityState === 'visible') {
        void refresh();
      }
    };
    document.addEventListener('visibilitychange', refreshShown);
    return () => {
      document.removeEventListener('visibilitychange', refreshShown);
    };
  }, [refresh]);

  const push = useCallback(
    async ({ repository, pullRequestId, commit }: PullRequestPush): Promise<ActionResult> => {
      const failure = t('pullRequests.pushError');
      if (threadId === null) {
        return failed(failure);
      }
      // Read again however it ends: what was shown may be no longer so.
      try {
        await threadService.pushPullRequest(threadId, { repository, pullRequestId, commit });
        await refresh();
        return succeeded();
      } catch (err) {
        console.error(failure, err);
        const message = reasonOf(err, failure);
        showError(message);
        await refresh();
        return failed(message);
      }
    },
    [threadId, refresh]
  );

  const actions = useMemo(() => ({ refresh, push }), [refresh, push]);

  return (
    <ThreadPullRequestsActionsContext value={actions}>
      <ThreadPullRequestsContext value={state}>{children}</ThreadPullRequestsContext>
    </ThreadPullRequestsActionsContext>
  );
}
