import { type Dispatch, useCallback } from 'react';

import type { OpenThreadAction } from '~/state/open-thread/open-thread.reducer';
import { useServerConnection } from '~/state/server-connection/server-connection.context';

interface QueueActions {
  /** Each names a message that waits by the id of its `send`. The same functions for as long as the thread and the connection are. */
  readonly sendNow: (sendId: string) => void;
  readonly unqueue: (sendId: string) => void;
  readonly editQueued: (sendId: string) => void;
}

/**
 * What can be asked of the messages that wait for the open thread's agent: to go now, to leave the queue, or to leave it for the
 * message box. Nothing changes here until the server says what waits by then: the turn of a message may have started meanwhile. So
 * one that is to be edited is only asked out of the queue, where its turn could start while it is edited, with its files kept in the
 * thread, and the reducer hands it to the message box once the server says it is out.
 */
export function useQueueActions(threadId: string | null, dispatch: Dispatch<OpenThreadAction>): QueueActions {
  const { isConnected, sendCommand } = useServerConnection();

  const sendNow = useCallback(
    (sendId: string) => {
      if (threadId !== null && isConnected) {
        sendCommand({ type: 'send_now', commandId: crypto.randomUUID(), threadId, sendId });
      }
    },
    [threadId, isConnected, sendCommand]
  );

  const unqueue = useCallback(
    (sendId: string) => {
      if (threadId !== null && isConnected) {
        sendCommand({ type: 'unqueue', commandId: crypto.randomUUID(), threadId, sendId });
      }
    },
    [threadId, isConnected, sendCommand]
  );

  const editQueued = useCallback(
    (sendId: string) => {
      if (threadId !== null && isConnected) {
        sendCommand({ type: 'unqueue', commandId: crypto.randomUUID(), threadId, sendId, keepFiles: true });
        dispatch({ type: 'edit_requested', commandId: sendId });
      }
    },
    [threadId, isConnected, sendCommand, dispatch]
  );

  return { sendNow, unqueue, editQueued };
}
