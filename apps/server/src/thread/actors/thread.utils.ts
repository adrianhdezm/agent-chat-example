import type { ServerEvent } from '@cortex/protocol';

import type { ThreadService } from '../thread.service.ts';
import type { ThreadContext } from './thread.context.ts';

/** Whether something was said that the agent of the next turn does not know: no harness has it, and none can be continued. */
export function isForgotten(threads: ThreadService, { harness, threadId }: ThreadContext): boolean {
  return harness === undefined && !threads.savedSession(threadId) && threads.hasMessages(threadId);
}

/** Tells every client that follows the thread, with the `notify` its machine was given. */
export function notifySubscribers(
  notify: (connectionId: string, event: ServerEvent) => void,
  { subscribers }: ThreadContext,
  event: ServerEvent
): void {
  for (const connectionId of subscribers) {
    notify(connectionId, event);
  }
}
