import { HarnessList } from '~/components/harness-list';
import { LoadError } from '~/components/load-error';
import { Skeleton } from '~/components/ui/skeleton';
import { useAgentList, useAgentListActions } from '~/state/agent-list/agent-list.context';

/** The part of the settings that says which of Claude and Codex is set up, and how to set up the other. */
export function HarnessesPage() {
  const { harnesses, error } = useAgentList();
  const { refresh } = useAgentListActions();
  return (
    <>
      <div>
        <h2 className="font-medium">Agent runners</h2>
        <p className="text-sm text-muted-foreground">
          Agents run on Claude or Codex. One is enough: agents of the other can be picked once it is set up.
        </p>
      </div>
      {error !== null && <LoadError error={error} onRetry={refresh} />}
      {harnesses === null && error === null && (
        <div role="status" className="flex flex-col gap-4">
          <span className="sr-only">Loading agent runners</span>
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      )}
      {harnesses !== null && <HarnessList harnesses={harnesses} />}
    </>
  );
}
