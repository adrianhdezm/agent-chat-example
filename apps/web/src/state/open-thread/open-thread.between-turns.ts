import { useCallback } from 'react';

import { useServerConnection } from '~/state/server-connection/server-connection.context';

/**
 * What is asked of the open thread while its agent does not work: to go back to a message, and to take the skills of its agent again.
 * Nothing changes here until the server says what the thread is by then: it may refuse.
 */
export function useBetweenTurnsActions(threadId: string | null) {
  const { isConnected, sendCommand } = useServerConnection();

  const rewind = useCallback(
    (messageId: string) => {
      if (threadId !== null && isConnected) {
        sendCommand({ type: 'rewind', commandId: crypto.randomUUID(), threadId, messageId });
      }
    },
    [threadId, isConnected, sendCommand]
  );

  const updateSkills = useCallback(() => {
    if (threadId !== null && isConnected) {
      sendCommand({ type: 'update_skills', commandId: crypto.randomUUID(), threadId });
    }
  }, [threadId, isConnected, sendCommand]);

  return { rewind, updateSkills };
}
