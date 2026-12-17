import { type ReactNode, useCallback, useEffect, useMemo, useReducer } from 'react';

import type { ServerEvent } from '@cortex/protocol';

import { useAgentList } from '~/contexts/agent-list-context';
import { useEnvironmentList } from '~/contexts/environment-list-context';
import { OpenThreadContext } from '~/contexts/open-thread-context';
import { useThreadList } from '~/contexts/thread-list-context';
import { useRoutedThread } from '~/hooks/use-routed-thread';
import { useServerSocket } from '~/hooks/use-server-socket';
import { openEnvironments } from '~/lib/environment-list';
import { hasMessages, noOpenThread, openThreadReducer } from '~/lib/open-thread';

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
  const { refresh } = useThreadList();
  const { agents, refresh: refreshAgents } = useAgentList();
  const { environments, refresh: refreshEnvironments } = useEnvironmentList();
  const [state, dispatch] = useReducer(openThreadReducer, noOpenThread);
  const { threadId, goneThreadId } = state;
  // One that was deleted since, or an environment that was archived, is no choice any longer.
  const chosenAgentId = agents.find(({ id }) => id === state.chosenAgentId)?.id ?? null;
  // Sent until something has been said; the server refuses another one after.
  const agentId = chosenAgentId !== null && !hasMessages(state) ? chosenAgentId : undefined;
  const chosenEnvironmentId = openEnvironments(environments).find(({ id }) => id === state.chosenEnvironmentId)?.id ?? null;
  const environmentId = chosenEnvironmentId !== null && !hasMessages(state) ? chosenEnvironmentId : undefined;

  const { isConnected, sendCommand } = useServerSocket((event) => {
    dispatch({ type: 'received', event });
    if (THREAD_LIST_EVENTS.includes(event.type)) {
      void refresh();
    }
    if (AGENT_LIST_EVENTS.includes(event.type)) {
      void refreshAgents();
    }
    if (ENVIRONMENT_LIST_EVENTS.includes(event.type)) {
      void refreshEnvironments();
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
        // What is undefined is not sent: JSON leaves it out.
        sendCommand({ type: 'send', threadId, content, agentId, environmentId });
        dispatch({ type: 'sent' });
      }
    },
    [threadId, isConnected, sendCommand, agentId, environmentId]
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

  const chooseEnvironment = useCallback((next: string) => {
    dispatch({ type: 'environment_chosen', environmentId: next });
  }, []);

  const value = useMemo(
    () => ({ ...state, chosenAgentId, chosenEnvironmentId, isConnected, open, close, send, stop, chooseAgent, chooseEnvironment }),
    [state, chosenAgentId, chosenEnvironmentId, isConnected, open, close, send, stop, chooseAgent, chooseEnvironment]
  );

  return <OpenThreadContext value={value}>{children}</OpenThreadContext>;
}
