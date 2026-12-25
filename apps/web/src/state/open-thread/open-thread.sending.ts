import { type Dispatch, useCallback } from 'react';

import type { ThreadChoice } from '~/state/open-thread/open-thread.choice';
import type { OpenThreadActions, SendOptions } from '~/state/open-thread/open-thread.context';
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
    (content: string, { files = [], rewindTo, isAside }: SendOptions & { readonly isAside: boolean }) => {
      if (threadId !== null && isConnected) {
        const commandId = crypto.randomUUID();
        const fileIds = files.length === 0 ? undefined : files.map(({ id }) => id);
        // What is undefined is not sent: JSON leaves it out.
        sendCommand({ type: 'send', commandId, threadId, content, fileIds, ...choice, rewindTo });
        const run = { model: choice.model ?? null, effort: choice.effort ?? null };
        dispatch({ type: 'sent', content, files, commandId, ...run, isAside });
      }
    },
    [threadId, isConnected, sendCommand, choice, dispatch]
  );
  const send = useCallback(
    (content: string, options: SendOptions = {}) => {
      say(content, { ...options, isAside: options.rewindTo !== undefined });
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
