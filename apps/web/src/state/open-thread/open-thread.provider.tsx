import { type ReactNode, useCallback, useEffect, useMemo, useReducer } from 'react';

import { useBetweenTurnsActions } from '~/state/open-thread/open-thread.between-turns';
import { useThreadChoice } from '~/state/open-thread/open-thread.choice';
import {
  OpenThreadActionsContext,
  OpenThreadContext,
  OpenThreadSummaryContext,
  type SendOptions
} from '~/state/open-thread/open-thread.context';
import { useQueueActions } from '~/state/open-thread/open-thread.queue';
import { noOpenThread, openThreadReducer } from '~/state/open-thread/open-thread.reducer';
import { useRoutedThread } from '~/state/open-thread/open-thread.routing';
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

  // Also after a reconnect: the `subscribed` it is answered with has what was missed.
  useEffect(() => {
    if (isConnected && threadId !== null) {
      sendCommand({ type: 'subscribe', commandId: crypto.randomUUID(), threadId });
    }
  }, [isConnected, threadId, sendCommand]);

  const send = useCallback(
    (content: string, { files = [], rewindTo }: SendOptions = {}) => {
      if (threadId !== null && isConnected) {
        const commandId = crypto.randomUUID();
        const fileIds = files.length === 0 ? undefined : files.map(({ id }) => id);
        // What is undefined is not sent: JSON leaves it out.
        sendCommand({ type: 'send', commandId, threadId, content, fileIds, ...choice, rewindTo });
        const run = { model: choice.model ?? null, effort: choice.effort ?? null };
        dispatch({ type: 'sent', content, files, commandId, ...run, isReplacement: rewindTo !== undefined });
      }
    },
    [threadId, isConnected, sendCommand, choice]
  );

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
      stop,
      rewind,
      updateSkills,
      sendNow,
      unqueue,
      editQueued
    }),
    [chooseAgent, chooseModel, chooseEffort, undoSwitch, open, close, send, stop, rewind, updateSkills, sendNow, unqueue, editQueued]
  );

  return (
    <OpenThreadActionsContext value={actions}>
      <OpenThreadSummaryContext value={summary}>
        <OpenThreadContext value={value}>{children}</OpenThreadContext>
      </OpenThreadSummaryContext>
    </OpenThreadActionsContext>
  );
}
