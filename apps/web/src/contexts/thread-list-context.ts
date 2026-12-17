import { createContext, useContext } from 'react';

import type { Thread } from '@cortex/protocol';

import type { ThreadListState } from '~/lib/thread-list';

export interface ThreadListContextValue extends ThreadListState {
  /** Reads the threads. False when it could not. */
  readonly refresh: () => Promise<boolean>;
  /** The new thread, or undefined when it could not be created. */
  readonly create: () => Promise<Thread | undefined>;
  /** Whether the thread was deleted. */
  readonly remove: (threadId: string) => Promise<boolean>;
}

export const ThreadListContext = createContext<ThreadListContextValue | null>(null);

/** The thread list, from the nearest `ThreadListProvider`. */
export function useThreadList(): ThreadListContextValue {
  const threadList = useContext(ThreadListContext);
  if (!threadList) {
    throw new Error('useThreadList needs a ThreadListProvider above it');
  }
  return threadList;
}
