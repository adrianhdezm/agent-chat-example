import { type ReactNode, useCallback, useEffect, useMemo, useReducer } from 'react';

import type { ServerEvent } from '@cortex/protocol';

import { useServerSocket } from '~/hooks/use-server-socket';
import { useAgentList, useAgentListActions } from '~/state/agent-list/agent-list.context';
import { useEnvironmentList, useEnvironmentListActions } from '~/state/environment-list/environment-list.context';
import { OpenThreadActionsContext, OpenThreadContext, OpenThreadSummaryContext } from '~/state/open-thread/open-thread.context';
import { noOpenThread, openThreadReducer } from '~/state/open-thread/open-thread.reducer';
import { useRoutedThread } from '~/state/open-thread/use-routed-thread';
import { useThreadChoice } from '~/state/open-thread/use-thread-choice';
import { refreshLists } from '~/state/refresh-lists';
import { useThreadList, useThreadListActions } from '~/state/thread-list/thread-list.context';

/**
 * The events after which the thread list is read again. `connected` gives the list its first load, and makes up for what was missed
 * before a reconnect; a rejected command may be about a thread that is gone.
 */
const THREAD_LIST_EVENTS: readonly ServerEvent['type'][] = ['connected', 'threads_changed', 'command_rejected'];

/** The same for the agents: a server that started again may have other credentials too. */
const AGENT_LIST_EVENTS: readonly ServerEvent['type'][] = ['connected', 'agents_changed'];

const ENVIRONMENT_LIST_EVENTS: readonly ServerEvent['type'][] = ['connected', 'environments_changed'];

/** The lists the server's events may have changed, as `refreshLists` reads them again. */
function useRefreshableLists() {
  const { status: threadsStatus } = useThreadList();
  const { status: agentsStatus } = useAgentList();
  const { status: environmentsStatus } = useEnvironmentList();
  const { refresh: refreshThreads } = useThreadListActions();
  const { refresh: refreshAgents } = useAgentListActions();
  const { refresh: refreshEnvironments } = useEnvironmentListActions();
  return [
    { events: THREAD_LIST_EVENTS, list: { status: threadsStatus, refresh: refreshThreads } },
    { events: AGENT_LIST_EVENTS, list: { status: agentsStatus, refresh: refreshAgents } },
    { events: ENVIRONMENT_LIST_EVENTS, list: { status: environmentsStatus, refresh: refreshEnvironments } }
  ];
}

/**
 * Holds the open thread, live over the WebSocket, and refreshes the lists of threads, agents and environments when something may have changed them. Which thread is
 * open is the URL's to say, so that a refresh, a link, and Back and Forward open it too.
 */
export function OpenThreadProvider({ children }: { readonly children: ReactNode }) {
  const lists = useRefreshableLists();
  const [state, dispatch] = useReducer(openThreadReducer, noOpenThread);
  const { threadId, goneThreadId } = state;
  const { chosen, choose, choice } = useThreadChoice(state, dispatch);

  const { isConnected, sendCommand } = useServerSocket((event) => {
    dispatch({ type: 'received', event });
    void refreshLists(lists.filter(({ events }) => events.includes(event.type)).map(({ list }) => list));
  });

  const { open, close } = useRoutedThread(dispatch, goneThreadId);

  // Also after a reconnect: the `subscribed` it is answered with has what was missed.
  useEffect(() => {
    if (isConnected && threadId !== null) {
      sendCommand({ type: 'subscribe', threadId });
    }
  }, [isConnected, threadId, sendCommand]);

  const send = useCallback(
    (content: string) => {
      if (threadId !== null && isConnected) {
        // What is undefined is not sent: JSON leaves it out.
        sendCommand({ type: 'send', threadId, content, ...choice });
        dispatch({ type: 'sent', content });
      }
    },
    [threadId, isConnected, sendCommand, choice]
  );

  const stop = useCallback(() => {
    if (threadId !== null && isConnected) {
      sendCommand({ type: 'stop', threadId });
      dispatch({ type: 'stop_requested' });
    }
  }, [threadId, isConnected, sendCommand]);

  const { chosenAgentId, chosenEnvironmentId } = chosen;
  const value = useMemo(
    () => ({ ...state, chosenAgentId, chosenEnvironmentId, isConnected }),
    [state, chosenAgentId, chosenEnvironmentId, isConnected]
  );
  const summary = useMemo(() => ({ threadId, isConnected }), [threadId, isConnected]);
  const actions = useMemo(() => ({ ...choose, open, close, send, stop }), [choose, open, close, send, stop]);

  return (
    <OpenThreadActionsContext value={actions}>
      <OpenThreadSummaryContext value={summary}>
        <OpenThreadContext value={value}>{children}</OpenThreadContext>
      </OpenThreadSummaryContext>
    </OpenThreadActionsContext>
  );
}
