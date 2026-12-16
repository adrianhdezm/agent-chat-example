import { cn } from '~/lib/utils';

/** Whether a thread's agent works, as a full dot that blinks, or waits for the user, as an empty one. The words are for who shows it. */
export function ThreadStatusDot({ isWorking }: { readonly isWorking: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-status={isWorking ? 'working' : 'waiting'}
      className={cn(
        'size-2 shrink-0 rounded-full',
        isWorking ? 'animate-blink bg-success motion-reduce:animate-none' : 'border border-muted-foreground'
      )}
    />
  );
}
