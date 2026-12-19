import type { Thread } from '@cortex/protocol';

import { createStateContext } from '~/state/create-state-context';
import type { ThreadListState } from '~/state/thread-list/thread-list.reducer';

/** What changes the thread list. The same functions for as long as the provider is there. */
export interface ThreadListActions {
  /** Reads the threads. False when it could not. */
  readonly refresh: () => Promise<boolean>;
  /** The new thread, or undefined when it could not be created. */
  readonly create: () => Promise<Thread | undefined>;
  /** Whether the thread was deleted. */
  readonly remove: (threadId: string) => Promise<boolean>;
}

/** The thread list, from the nearest `ThreadListProvider`. */
export const [ThreadListContext, useThreadList] = createStateContext<ThreadListState>('useThreadList', 'ThreadListProvider');

/** What changes it, from the same provider. */
export const [ThreadListActionsContext, useThreadListActions] = createStateContext<ThreadListActions>(
  'useThreadListActions',
  'ThreadListProvider'
);
