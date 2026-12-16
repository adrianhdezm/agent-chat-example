import { AgentCard } from '~/components/agent-card';
import { NewAgentDialog } from '~/components/new-agent-dialog';
import { PageHeader } from '~/components/page-header';
import { Alert, AlertDescription } from '~/components/ui/alert';
import { SidebarInset } from '~/components/ui/sidebar';
import { Skeleton } from '~/components/ui/skeleton';
import { useAgentList } from '~/contexts/agent-list-context';

/** The agents a thread can be with, as cards, and where a new one is made. */
export function AgentsPage() {
  const { status, agents, error } = useAgentList();
  return (
    <SidebarInset className="min-w-0">
      <PageHeader>
        <h1 className="flex-1 truncate text-sm font-medium">Agents</h1>
        <NewAgentDialog />
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 sm:p-6">
          <p className="text-sm text-muted-foreground">You can pick any of these for a new thread.</p>
          {error !== null && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {status === 'loading' && (
            <div role="status" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <span className="sr-only">Loading agents</span>
              <Skeleton className="h-32" />
              <Skeleton className="h-32" />
            </div>
          )}
          <ul aria-label="Agents" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {agents.map((agent) => (
              <li key={agent.id} className="min-w-0">
                <AgentCard agent={agent} />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </SidebarInset>
  );
}
