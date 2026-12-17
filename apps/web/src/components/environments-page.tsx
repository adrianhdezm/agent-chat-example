import { EnvironmentCard } from '~/components/environment-card';
import { NewEnvironmentDialog } from '~/components/new-environment-dialog';
import { PageHeader } from '~/components/page-header';
import { Alert, AlertDescription } from '~/components/ui/alert';
import { SidebarInset } from '~/components/ui/sidebar';
import { Skeleton } from '~/components/ui/skeleton';
import { useEnvironmentList } from '~/contexts/environment-list-context';

/** The environments as cards, those that are archived last, and where a new one is made. */
export function EnvironmentsPage() {
  const { status, environments, error } = useEnvironmentList();
  const sorted = environments.toSorted((one, other) => Number(one.isArchived) - Number(other.isArchived));
  return (
    <SidebarInset className="min-w-0">
      <PageHeader>
        <h1 className="flex-1 truncate text-sm font-medium">Environments</h1>
        <NewEnvironmentDialog />
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 sm:p-6">
          <p className="text-sm text-muted-foreground">
            Each is a folder of its own for agents to work in, and tells them what it is for. You pick one for a new thread.
          </p>
          {error !== null && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {status === 'loading' && (
            <div role="status" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <span className="sr-only">Loading environments</span>
              <Skeleton className="h-32" />
            </div>
          )}
          <ul aria-label="Environments" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {sorted.map((environment) => (
              <li key={environment.id} className="min-w-0">
                <EnvironmentCard environment={environment} />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </SidebarInset>
  );
}
