import { TriangleAlertIcon } from 'lucide-react';

import type { HarnessStatus } from '@cortex/protocol';

import { cn } from '~/lib/utils';

/** How the login of a harness stands, at a glance; what is beside it says it in words. A shape of its own is for what needs a look. */
export function HarnessStatusMark({ status }: { readonly status: HarnessStatus }) {
  if (status === 'refused' || status === 'unverified') {
    return (
      <TriangleAlertIcon
        aria-hidden="true"
        className={cn('size-3 shrink-0', status === 'refused' ? 'text-destructive' : 'text-muted-foreground')}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        'size-2 shrink-0 rounded-full',
        status === 'ready' && 'bg-success',
        status === 'checking' && 'animate-blink bg-muted-foreground motion-reduce:animate-none',
        status === 'not_set_up' && 'border border-muted-foreground'
      )}
    />
  );
}
