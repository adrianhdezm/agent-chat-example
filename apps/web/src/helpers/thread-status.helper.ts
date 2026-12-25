import type { ThreadStatus } from '@cortex/protocol';

/** What a thread is at, in words, for whom its dot does not say it. */
export const STATUS_TEXT: Record<ThreadStatus, string> = {
  working: 'The agent is working',
  finished: 'Finished since you last looked',
  waiting: 'Waiting for you'
};

/** What is folded away with a project, in words: how many threads, and what is going on in them when there is something. */
export function describeHidden(count: number, status: 'working' | 'finished' | null): string {
  const threads = count === 1 ? '1 thread' : `${String(count)} threads`;
  if (status === null) {
    return threads;
  }
  return `${threads}: ${status === 'working' ? 'an agent is working' : 'one finished since you last looked'}`;
}
