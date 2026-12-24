import { DefaultHarnessField } from '~/components/default-harness-field';
import { DefaultModelField } from '~/components/default-model-field';
import { LoadError } from '~/components/load-error';
import { Skeleton } from '~/components/ui/skeleton';
import { useAgentList, useAgentListActions } from '~/state/agent-list/agent-list.context';

/** The part of the settings with what holds for the whole app: what threads start with. Each is saved as it is picked. */
export function GeneralSettingsPage() {
  const { harnesses, error } = useAgentList();
  const { refresh } = useAgentListActions();
  return (
    <>
      <div>
        <h2 className="font-medium">General</h2>
        <p className="text-sm text-muted-foreground">
          What threads run on unless you pick something else. Credentials and folders are set in the <code>.env</code> file of the server.
        </p>
      </div>
      {error !== null && <LoadError error={error} onRetry={refresh} />}
      {harnesses === null && error === null && (
        <div role="status" className="flex flex-col gap-2">
          <span className="sr-only">Loading settings</span>
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      )}
      {harnesses !== null && (
        <div className="divide-y rounded-xl border">
          <DefaultHarnessField harnesses={harnesses} />
          {harnesses.harnesses.map((harness) => (
            <DefaultModelField key={harness.id} harness={harness} />
          ))}
        </div>
      )}
    </>
  );
}
