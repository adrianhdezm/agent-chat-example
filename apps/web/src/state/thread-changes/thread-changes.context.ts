import type { ActionResult } from '~/lib/action-result';
import { createStateContext } from '~/state/create-state-context';
import type { PullRequestActions } from '~/state/thread-changes/thread-changes.pull-requests';
import type { ThreadChangesState } from '~/state/thread-changes/thread-changes.reducer';

/** What reads and shows them. The same functions for as long as the thread is open. */
export interface ThreadChangesActions extends PullRequestActions {
  readonly refresh: () => Promise<ActionResult>;
  /** Shows them, as they are by now. */
  readonly show: () => void;
  readonly hide: () => void;
}

/** What the open thread changed in its repositories, from the nearest `ThreadChangesProvider`. */
export const [ThreadChangesContext, useThreadChanges] = createStateContext<ThreadChangesState>('useThreadChanges', 'ThreadChangesProvider');

/** What reads and shows it, from the same provider. */
export const [ThreadChangesActionsContext, useThreadChangesActions] = createStateContext<ThreadChangesActions>(
  'useThreadChangesActions',
  'ThreadChangesProvider'
);
