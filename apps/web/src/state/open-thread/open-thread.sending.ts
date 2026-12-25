import { type Dispatch, useCallback } from 'react';

import type { ThreadChoice } from '~/state/open-thread/open-thread.choice';
import type { OpenThreadActions } from '~/state/open-thread/open-thread.context';
import type { OpenThreadAction } from '~/state/open-thread/open-thread.reducer';
import { useServerConnection } from '~/state/server-connection/server-connection.context';

/** What says something in the open thread, with what is picked for it. Neither does anything without a thread or a connection. */
export function useSending(
  threadId: string | null,
  choice: ThreadChoice['choice'],
  dispatch: Dispatch<OpenThreadAction>
): Pick<OpenThreadActions, 'send' | 'sendAside'> {
  const { isConnected, sendCommand } = useServerConnection();

  const say = useCallback(
    (content: string, { rewindTo, isAside }: { readonly rewindTo?: string | undefined; readonly isAside: boolean }) => {
      if (threadId !== null && isConnected) {
        const commandId = crypto.randomUUID();
        // What is undefined is not sent: JSON leaves it out.
        sendCommand({ type: 'send', commandId, threadId, content, ...choice, rewindTo });
        const run = { model: choice.model ?? null, effort: choice.effort ?? null };
        dispatch({ type: 'sent', content, commandId, ...run, isAside });
      }
    },
    [threadId, isConnected, sendCommand, choice, dispatch]
  );
  const send = useCallback(
    (content: string, rewindTo?: string) => {
      say(content, { rewindTo, isAside: rewindTo !== undefined });
    },
    [say]
  );
  const sendAside = useCallback(
    (content: string) => {
      say(content, { isAside: true });
    },
    [say]
  );

  return { send, sendAside };
}
