import { createContext, useContext } from 'react';

import type { Conversation } from '~/lib/conversation';

export interface OpenThread {
  readonly conversation: Conversation;
  readonly isConnected: boolean;
  readonly open: (threadId: string | null) => void;
  readonly send: (content: string) => void;
}

export const OpenThreadContext = createContext<OpenThread | null>(null);

/** The open thread, from the nearest `OpenThreadProvider`. */
export function useOpenThread(): OpenThread {
  const openThread = useContext(OpenThreadContext);
  if (!openThread) {
    throw new Error('useOpenThread needs an OpenThreadProvider above it');
  }
  return openThread;
}
