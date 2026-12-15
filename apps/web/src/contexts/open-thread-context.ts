import { createContext, useContext } from 'react';

import type { OpenThreadState } from '~/lib/open-thread';

export interface OpenThreadContextValue extends OpenThreadState {
  readonly isConnected: boolean;
  readonly open: (threadId: string | null) => void;
  readonly send: (content: string) => void;
}

export const OpenThreadContext = createContext<OpenThreadContextValue | null>(null);

/** The open thread, from the nearest `OpenThreadProvider`. */
export function useOpenThread(): OpenThreadContextValue {
  const openThread = useContext(OpenThreadContext);
  if (!openThread) {
    throw new Error('useOpenThread needs an OpenThreadProvider above it');
  }
  return openThread;
}
