import { HARNESS_NAME } from '@cortex/protocol';

import { HarnessStatusMark } from '~/components/harness-status-mark';
import { STATUS_LABEL } from '~/helpers/harness.helper';
import { cn } from '~/lib/utils';
import { useAgentList } from '~/state/agent-list/agent-list.context';
import { useOpenThreadSummary } from '~/state/open-thread/open-thread.context';

/**
 * Whether the server is reachable and, when it is, what it can run threads on: each harness that has a login, with how that stands.
 * The message box says so too, for when the sidebar is closed.
 */
export function ConnectionStatus({ className }: { readonly className?: string }) {
  const { isConnected } = useOpenThreadSummary();
  const { harnesses } = useAgentList();
  const loggedIn = harnesses?.harnesses.filter(({ status }) => status !== 'not_set_up');
  return (
    <p role="status" className={cn('flex items-center gap-2 text-xs text-muted-foreground', className)}>
      {!isConnected && (
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2 rounded-full bg-destructive" />
          Disconnected
        </span>
      )}
      {isConnected && loggedIn === undefined && 'Connected'}
      {isConnected && loggedIn?.length === 0 && (
        <span className="flex items-center gap-1.5">
          <HarnessStatusMark status="not_set_up" />
          Not set up
        </span>
      )}
      {isConnected &&
        loggedIn?.map(({ id, status }) => (
          <span key={id} className="flex items-center gap-1.5">
            <HarnessStatusMark status={status} />
            <span>
              {HARNESS_NAME[id]}
              <span className="sr-only">: {STATUS_LABEL[status]}. </span>
            </span>
          </span>
        ))}
    </p>
  );
}
