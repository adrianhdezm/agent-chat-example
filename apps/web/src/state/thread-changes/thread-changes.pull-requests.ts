import { useMemo } from 'react';

import type { PullRequest } from '@cortex/protocol';

import { type ActionResult, failed, succeeded } from '~/lib/action-result';
import { showError } from '~/lib/error-toast';
import { reasonOf } from '~/lib/http-error';
import { ThreadService } from '~/services/thread.service';

const threadService = new ThreadService();

/** What the user does with the pull requests of the open thread. */
export interface PullRequestActions {
  /** Pushes one as it was shown, and opens it when it is not open yet. A toast says why it cannot be. */
  readonly pushPullRequest: (pullRequest: PullRequest) => Promise<ActionResult>;
  /** Drops one that is only proposed. */
  readonly dismissPullRequest: (pullRequestId: string) => Promise<ActionResult>;
}

/** The part of `ThreadChangesProvider` that is about pull requests. */
export function usePullRequestActions(threadId: string | null, refresh: () => Promise<ActionResult>): PullRequestActions {
  return useMemo(() => {
    // Read again however it ends: what was shown may be no longer so.
    const change = async (request: (openId: string) => Promise<void>, failure: string): Promise<ActionResult> => {
      if (threadId === null) {
        return failed(failure);
      }
      try {
        await request(threadId);
        await refresh();
        return succeeded();
      } catch (err) {
        console.error(failure, err);
        const message = reasonOf(err, failure);
        showError(message);
        await refresh();
        return failed(message);
      }
    };
    return {
      pushPullRequest: ({ id, commit }) =>
        change((openId) => threadService.pushPullRequest(openId, id, commit), 'Could not push the pull request'),
      dismissPullRequest: (id) => change((openId) => threadService.dismissPullRequest(openId, id), 'Could not dismiss the pull request')
    };
  }, [threadId, refresh]);
}
