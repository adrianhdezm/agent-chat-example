import { type ReactNode, useCallback, useEffect, useMemo, useReducer } from 'react';

import type { ServerEvent } from '@agent-chat/protocol';

import { useAgentList } from '~/contexts/agent-list-context';
import { OpenThreadContext } from '~/contexts/open-thread-context';
import { useThreadList } from '~/contexts/thread-list-context';
import { useRoutedThread } from '~/hooks/use-routed-thread';
import { useServerSocket } from '~/hooks/use-server-socket';
import { hasMessages, noOpenThread, openThreadReducer } from '~/lib/open-thread';

/**
 * The events after which the thread list is read again. `connected` gives the list its first load, and makes up for what was missed
 * before a reconnect; a rejected command may be about a thread that is gone.
 */
const THREAD_LIST_EVENTS: readonly ServerEvent['type'][] = ['connected', 'threads_changed', 'command_rejected'];

/** The same for the agents: a server that started again may have other credentials too. */
const AGENT_LIST_EVENTS: readonly ServerEvent['type'][] = ['connected', 'agents_changed'];

/**
 * Holds the open thread, live over the WebSocket, and refreshes the lists of threads and agents when something may have changed them. Which thread is
 * open is the URL's to say, so that a refresh, a link, and Back and Forward open it too.
 */
export function OpenThreadProvider({ children }: { readonly children: ReactNode }) {
  const { refresh } = useThreadList();
  const { agents, refresh: refreshAgents } = useAgentList();
  const [state, dispatch] = useReducer(openThreadReducer, noOpenThread);
  const { threadId, goneThreadId } = state;
  // One that was deleted since is no choice any longer.
  const chosenAgentId = agents.find(({ id }) => id === state.chosenAgentId)?.id ?? null;
  // Sent until something has been said; the server refuses another one after.
  const agentId = chosenAgentId !== null && !hasMessages(state) ? chosenAgentId : undefined;

  const { isConnected, sendCommand } = useServerSocket((event) => {
    dispatch({ type: 'received', event });
    if (THREAD_LIST_EVENTS.includes(event.type)) {
      void refresh();
    }
    if (AGENT_LIST_EVENTS.includes(event.type)) {
      void refreshAgents();
    }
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
        sendCommand(agentId === undefined ? { type: 'send', threadId, content } : { type: 'send', threadId, content, agentId });
        dispatch({ type: 'sent' });
      }
    },
    [threadId, isConnected, sendCommand, agentId]
  );

  const stop = useCallback(() => {
    if (threadId !== null && isConnected) {
      sendCommand({ type: 'stop', threadId });
      dispatch({ type: 'stop_requested' });
    }
  }, [threadId, isConnected, sendCommand]);

  const chooseAgent = useCallback((next: string) => {
    dispatch({ type: 'agent_chosen', agentId: next });
  }, []);

  const value = useMemo(
    () => ({ ...state, chosenAgentId, isConnected, open, close, send, stop, chooseAgent }),
    [state, chosenAgentId, isConnected, open, close, send, stop, chooseAgent]
  );

  return <OpenThreadContext value={value}>{children}</OpenThreadContext>;
}
