import { type ReactNode, useCallback, useEffect, useMemo, useReducer } from 'react';

import type { ServerEvent } from '@cortex/protocol';

import { keepOnlyThreads } from '~/helpers/thread-store.helper';
import { failed, succeeded } from '~/lib/action-result';
import { showError } from '~/lib/error-toast';
import { refreshList } from '~/lib/refresh-lists';
import { ThreadService } from '~/services/thread.service';
import { useServerEvent } from '~/state/server-connection/server-connection.context';
import { ThreadListActionsContext, ThreadListContext } from '~/state/thread-list/thread-list.context';
import { emptyThreadList, threadListReducer } from '~/state/thread-list/thread-list.reducer';
import { useListRefresh } from '~/state/use-list-refresh';

/**
 * The events after which the list is read again. `connected` gives it its first load, and makes up for what was missed before a
 * reconnect; a rejected command may be about a thread that is gone.
 */
const REFRESH_EVENTS: readonly ServerEvent['type'][] = ['connected', 'threads_changed', 'command_rejected'];

const threadService = new ThreadService();

async function loadThreads() {
  const threads = await threadService.list();
  return { type: 'loaded' as const, threads };
}

/** Holds the thread list and the requests that change it, and reads it again when the server says it changed. */
export function ThreadListProvider({ children }: { readonly children: ReactNode }) {
  const [state, dispatch] = useReducer(threadListReducer, emptyThreadList);
  const { refresh, markChanged } = useListRefresh(loadThreads, dispatch, 'Could not load the threads');

  // Every thread there is, so also what tells which are gone. Not each answer, as one that came too late may lack a new thread.
  useEffect(() => {
    if (state.status === 'ready') {
      keepOnlyThreads(state.threads.map(({ id }) => id));
    }
  }, [state]);

  useServerEvent((event) => {
    if (REFRESH_EVENTS.includes(event.type)) {
      void refreshList({ status: state.status, refresh });
    }
  });

  const create = useCallback(
    async (projectId?: string) => {
      try {
        const thread = await threadService.create(projectId === undefined ? {} : { projectId });
        markChanged();
        dispatch({ type: 'created', thread });
        return succeeded(thread);
      } catch (err) {
        console.error('Could not create a thread', err);
        showError('Could not create a thread');
        return failed('Could not create a thread');
      }
    },
    [markChanged]
  );

  const rename = useCallback(
    async (threadId: string, title: string) => {
      try {
        const renamed = await threadService.rename(threadId, title);
        markChanged();
        dispatch({ type: 'renamed', threadId, title: renamed.title });
        return succeeded();
      } catch (err) {
        console.error('Could not rename the thread', err);
        showError('Could not rename the thread');
        return failed('Could not rename the thread');
      }
    },
    [markChanged]
  );

  const remove = useCallback(
    async (threadId: string) => {
      try {
        await threadService.delete(threadId);
        markChanged();
        dispatch({ type: 'deleted', threadId });
        return succeeded();
      } catch (err) {
        console.error('Could not delete the thread', err);
        showError('Could not delete the thread');
        return failed('Could not delete the thread');
      }
    },
    [markChanged]
  );

  const actions = useMemo(() => ({ refresh, create, rename, remove }), [refresh, create, rename, remove]);

  return (
    <ThreadListContext value={state}>
      <ThreadListActionsContext value={actions}>{children}</ThreadListActionsContext>
    </ThreadListContext>
  );
}
