import type { ServerEvent } from '@cortex/protocol';

import type { HarnessService } from '../../harness/harness.service.ts';
import type { ThreadService } from '../thread.service.ts';
import type { Workspace } from '../workspace.service.ts';
import type { ThreadContext } from './thread.context.ts';

/** What a thread machine is given when it is made. */
export interface ThreadDeps {
  readonly threads: ThreadService;
  readonly harnesses: HarnessService;
  readonly workspace: Workspace;
  /** Tells one client, by the id of its connection. */
  readonly notify: (connectionId: string, event: ServerEvent) => void;
}

/** Whether something was said that the agent of the next turn does not know: no harness has it, and none can be continued. */
export function isForgotten(threads: ThreadService, { harness, threadId }: ThreadContext): boolean {
  return harness === undefined && !threads.savedSession(threadId) && threads.hasMessages(threadId);
}

/** Tells every client that follows the thread. */
export function notifySubscribers({ notify }: ThreadDeps, { subscribers }: ThreadContext, event: ServerEvent): void {
  for (const connectionId of subscribers) {
    notify(connectionId, event);
  }
}
