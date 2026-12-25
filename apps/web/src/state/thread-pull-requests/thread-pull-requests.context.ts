import type { PullRequestPush } from '@cortex/protocol';

import type { ActionResult } from '~/lib/action-result';
import { createStateContext } from '~/state/create-state-context';
import type { ThreadPullRequestsState } from '~/state/thread-pull-requests/thread-pull-requests.reducer';

/** What reads and changes them. The same functions for as long as the thread is open. */
export interface ThreadPullRequestsActions {
  readonly refresh: () => Promise<ActionResult>;
  /** Pushes what was shown, and opens a pull request of it when none is open. A toast says why it cannot be. */
  readonly push: (push: PullRequestPush) => Promise<ActionResult>;
}

/** The pull requests of the open thread, from the nearest `ThreadPullRequestsProvider`. */
export const [ThreadPullRequestsContext, useThreadPullRequests] = createStateContext<ThreadPullRequestsState>(
  'useThreadPullRequests',
  'ThreadPullRequestsProvider'
);

/** What reads and changes them, from the same provider. */
export const [ThreadPullRequestsActionsContext, useThreadPullRequestsActions] = createStateContext<ThreadPullRequestsActions>(
  'useThreadPullRequestsActions',
  'ThreadPullRequestsProvider'
);
