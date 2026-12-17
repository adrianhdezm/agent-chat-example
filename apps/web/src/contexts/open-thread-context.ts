import { createContext, useContext } from 'react';

import type { OpenThreadState } from '~/lib/open-thread';

export interface OpenThreadContextValue extends OpenThreadState {
  readonly isConnected: boolean;
  readonly open: (threadId: string) => void;
  /** Closes the thread if it is the one that is open by now. */
  readonly close: (threadId: string) => void;
  readonly send: (content: string) => void;
  /** Asks the agent to end its turn where it is. */
  readonly stop: () => void;
  /** Picks the agent the thread is to be with, which its first message sends. */
  readonly chooseAgent: (agentId: string) => void;
  /** Picks the environment it is to be in, in the same way. */
  readonly chooseEnvironment: (environmentId: string) => void;
  /** Picks the branch it is to start on there; null for a new one. */
  readonly chooseBranch: (branch: string | null) => void;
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
