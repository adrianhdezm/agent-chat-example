import { cn } from '~/lib/utils';
import { useOpenThreadSummary } from '~/state/open-thread/open-thread.context';

/** Whether the server is reachable. The message box says so too, for when the sidebar is closed. */
export function ConnectionStatus({ className }: { readonly className?: string }) {
  const { isConnected } = useOpenThreadSummary();
  return (
    <p role="status" className={cn('flex items-center gap-1.5 text-xs text-muted-foreground', className)}>
      <span aria-hidden="true" className={cn('size-2 rounded-full', isConnected ? 'bg-success' : 'bg-destructive')} />
      {isConnected ? 'Connected' : 'Disconnected'}
    </p>
  );
}
