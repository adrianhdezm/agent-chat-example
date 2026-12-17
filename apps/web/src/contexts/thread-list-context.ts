import { createContext, useContext } from 'react';

import type { Thread } from '@cortex/protocol';

import type { ThreadListState } from '~/lib/thread-list';

export interface ThreadListContextValue extends ThreadListState {
  readonly refresh: () => Promise<void>;
  /** The new thread, or undefined when it could not be created. Named another one, it is in the same files. */
  readonly create: (besideThreadId?: string) => Promise<Thread | undefined>;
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
