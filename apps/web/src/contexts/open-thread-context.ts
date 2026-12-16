import { createContext, useContext } from 'react';

import type { HarnessId } from '@agent-chat/protocol';

import type { OpenThreadState } from '~/lib/open-thread';

export interface OpenThreadContextValue extends OpenThreadState {
  readonly isConnected: boolean;
  readonly open: (threadId: string) => void;
  /** Closes the thread if it is the one that is open by now. */
  readonly close: (threadId: string) => void;
  readonly send: (content: string) => void;
  /** Asks the agent to end its turn where it is. */
  readonly stop: () => void;
  /** Picks the harness the thread is to run on, which its first message sends. */
  readonly chooseHarness: (harness: HarnessId) => void;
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
