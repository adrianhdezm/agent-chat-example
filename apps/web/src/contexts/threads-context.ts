import { createContext, useContext } from 'react';

import type { Thread } from '@agent-chat/shared';

import type { ThreadListState } from '~/lib/thread-list';

export interface Threads extends ThreadListState {
  readonly refresh: () => Promise<void>;
  /** The new thread, or undefined when it could not be created. */
  readonly create: () => Promise<Thread | undefined>;
  /** Whether the thread was deleted. */
  readonly remove: (threadId: string) => Promise<boolean>;
}

export const ThreadsContext = createContext<Threads | null>(null);

/** The thread list, from the nearest `ThreadsProvider`. */
export function useThreads(): Threads {
  const threads = useContext(ThreadsContext);
  if (!threads) {
    throw new Error('useThreads needs a ThreadsProvider above it');
  }
  return threads;
}
