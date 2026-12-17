import { type ReactNode, useCallback, useEffect, useMemo, useReducer } from 'react';

import type { ServerEvent } from '@cortex/protocol';

import { useAgentList } from '~/contexts/agent-list-context';
import { useEnvironmentList } from '~/contexts/environment-list-context';
import { OpenThreadContext } from '~/contexts/open-thread-context';
import { useThreadList } from '~/contexts/thread-list-context';
import { useRoutedThread } from '~/hooks/use-routed-thread';
import { useServerSocket } from '~/hooks/use-server-socket';
import { useThreadChoice } from '~/hooks/use-thread-choice';
import { noOpenThread, openThreadReducer } from '~/lib/open-thread';
import { refreshLists } from '~/lib/refresh-lists';

/**
 * The events after which the thread list is read again. `connected` gives the list its first load, and makes up for what was missed
 * before a reconnect; a rejected command may be about a thread that is gone.
 */
const THREAD_LIST_EVENTS: readonly ServerEvent['type'][] = ['connected', 'threads_changed', 'command_rejected'];

/** The same for the agents: a server that started again may have other credentials too. */
const AGENT_LIST_EVENTS: readonly ServerEvent['type'][] = ['connected', 'agents_changed'];

const ENVIRONMENT_LIST_EVENTS: readonly ServerEvent['type'][] = ['connected', 'environments_changed'];

/**
 * Holds the open thread, live over the WebSocket, and refreshes the lists of threads, agents and environments when something may have changed them. Which thread is
 * open is the URL's to say, so that a refresh, a link, and Back and Forward open it too.
 */
export function OpenThreadProvider({ children }: { readonly children: ReactNode }) {
  const threadList = useThreadList();
  const agentList = useAgentList();
  const environmentList = useEnvironmentList();
  const [state, dispatch] = useReducer(openThreadReducer, noOpenThread);
  const { threadId, goneThreadId } = state;
  const { choice, choosing } = useThreadChoice(state, dispatch);

  const { isConnected, sendCommand } = useServerSocket((event) => {
    dispatch({ type: 'received', event });
    const lists = [
      { events: THREAD_LIST_EVENTS, list: threadList },
      { events: AGENT_LIST_EVENTS, list: agentList },
      { events: ENVIRONMENT_LIST_EVENTS, list: environmentList }
    ];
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

  const value = useMemo(
    () => ({ ...state, ...choosing, isConnected, open, close, send, stop }),
    [state, choosing, isConnected, open, close, send, stop]
  );

  return <OpenThreadContext value={value}>{children}</OpenThreadContext>;
}
