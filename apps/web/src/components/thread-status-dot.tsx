import type { ThreadStatus } from '@agent-chat/protocol';

import { cn } from '~/lib/utils';

const DOT: Record<ThreadStatus, string> = {
  working: 'animate-blink bg-success motion-reduce:animate-none',
  finished: 'bg-primary',
  waiting: 'border border-muted-foreground'
};

/** What a thread is at: a dot that blinks while its agent works, a still one once it has finished unseen, and an empty one otherwise. */
export function ThreadStatusDot({ status }: { readonly status: ThreadStatus }) {
  return <span aria-hidden="true" data-status={status} className={cn('size-2 shrink-0 rounded-full', DOT[status])} />;
}
