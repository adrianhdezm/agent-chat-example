import type { ThreadStatus } from '@cortex/protocol';

import type { ThreadModel } from '../storage/thread.schema.ts';

/** Whether the agent ended a turn that nobody has seen, since the thread was last open. */
export function hasUnseenEnd({ lastFinishedAt, lastSeenAt }: Pick<ThreadModel, 'lastFinishedAt' | 'lastSeenAt'>): boolean {
  return lastFinishedAt !== null && (lastSeenAt === null || lastFinishedAt > lastSeenAt);
}

/** How the clients see a thread: `working` while its agent is on a turn, `finished` while that end is unseen, else `waiting`. */
export function threadStatus(thread: Pick<ThreadModel, 'lastFinishedAt' | 'lastSeenAt'>, isWorking: boolean): ThreadStatus {
  if (isWorking) {
    return 'working';
  }
  return hasUnseenEnd(thread) ? 'finished' : 'waiting';
}
