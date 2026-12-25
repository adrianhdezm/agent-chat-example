import { type ReactNode, useCallback, useMemo, useReducer } from 'react';

import { useBetweenTurnsActions } from '~/state/open-thread/open-thread.between-turns';
import { useThreadChoice } from '~/state/open-thread/open-thread.choice';
import { OpenThreadActionsContext, OpenThreadContext, OpenThreadSummaryContext } from '~/state/open-thread/open-thread.context';
import { useFollowing } from '~/state/open-thread/open-thread.following';
import { useQueueActions } from '~/state/open-thread/open-thread.queue';
import { noOpenThread, openThreadReducer } from '~/state/open-thread/open-thread.reducer';
import { useRoutedThread } from '~/state/open-thread/open-thread.routing';
import { useSending } from '~/state/open-thread/open-thread.sending';
import { useServerConnection, useServerEvent } from '~/state/server-connection/server-connection.context';

/**
 * Holds the open thread, live over the server's connection. Which thread is open is the URL's to say, so that a refresh, a link, and
 * Back and Forward open it too.
 */
export function OpenThreadProvider({ children }: { readonly children: ReactNode }) {
  const [state, dispatch] = useReducer(openThreadReducer, noOpenThread);
  const { threadId, goneThreadId } = state;
  const { chosenAgentId, chosenModel, chooseAgent, chooseModel, chooseEffort, undoSwitch, choice } = useThreadChoice(state, dispatch);
  const { isConnected, sendCommand } = useServerConnection();

  useServerEvent((event) => {
    dispatch({ type: 'received', event });
  });

  const { open, close } = useRoutedThread(dispatch, goneThreadId);

  useFollowing(state);

  const { send, sendAside } = useSending(threadId, choice, dispatch);

  const stop = useCallback(() => {
    if (threadId !== null && isConnected) {
      sendCommand({ type: 'stop', commandId: crypto.randomUUID(), threadId });
      dispatch({ type: 'stop_requested' });
    }
  }, [threadId, isConnected, sendCommand]);

  const { rewind, updateSkills } = useBetweenTurnsActions(threadId);
  const { sendNow, unqueue, editQueued } = useQueueActions(threadId, dispatch);

  const value = useMemo(() => ({ ...state, chosenAgentId, chosenModel, isConnected }), [state, chosenAgentId, chosenModel, isConnected]);
  const summary = useMemo(() => ({ threadId, isConnected }), [threadId, isConnected]);
  const actions = useMemo(
    () => ({
      chooseAgent,
      chooseModel,
      chooseEffort,
      undoSwitch,
      open,
      close,
      send,
      sendAside,
      stop,
      rewind,
      updateSkills,
      sendNow,
      unqueue,
      editQueued
    }),
    [
      chooseAgent,
      chooseModel,
      chooseEffort,
      undoSwitch,
      open,
      close,
      send,
      sendAside,
      stop,
      rewind,
      updateSkills,
      sendNow,
      unqueue,
      editQueued
    ]
  );

  return (
    <OpenThreadActionsContext value={actions}>
      <OpenThreadSummaryContext value={summary}>
        <OpenThreadContext value={value}>{children}</OpenThreadContext>
      </OpenThreadSummaryContext>
    </OpenThreadActionsContext>
  );
}
