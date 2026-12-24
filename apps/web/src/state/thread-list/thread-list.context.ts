import type { Thread } from '@cortex/protocol';

import type { ActionResult } from '~/lib/action-result';
import { createStateContext } from '~/state/create-state-context';
import type { ThreadListState } from '~/state/thread-list/thread-list.reducer';

/**
 * What changes the thread list. The same functions for as long as the provider is there. Each says how it ended; the provider has
 * shown why it failed, but for `refresh`, whose list says it.
 */
export interface ThreadListActions {
  readonly refresh: () => Promise<ActionResult>;
  /** Starts a thread, in the project when one is named. */
  readonly create: (projectId?: string) => Promise<ActionResult<Thread>>;
  /** Gives the thread the title, as the server keeps it. */
  readonly rename: (threadId: string, title: string) => Promise<ActionResult>;
  readonly remove: (threadId: string) => Promise<ActionResult>;
}

/** The thread list, from the nearest `ThreadListProvider`. */
export const [ThreadListContext, useThreadList] = createStateContext<ThreadListState>('useThreadList', 'ThreadListProvider');

/** What changes it, from the same provider. */
export const [ThreadListActionsContext, useThreadListActions] = createStateContext<ThreadListActions>(
  'useThreadListActions',
  'ThreadListProvider'
);
