import { PlugIcon } from 'lucide-react';

import { LoadError } from '~/components/load-error';
import { McpServerCard } from '~/components/mcp-server-card';
import { NewMcpServerDialog } from '~/components/new-mcp-server-dialog';
import { PageHeader } from '~/components/page-header';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '~/components/ui/empty';
import { Skeleton } from '~/components/ui/skeleton';
import { useMcpServerList, useMcpServerListActions } from '~/state/mcp-server-list/mcp-server-list.context';

/** The MCP servers there are, as cards, and where a new one is made. */
export function McpServersPage() {
  const { status, servers, error } = useMcpServerList();
  const { refresh } = useMcpServerListActions();
  return (
    <>
      <PageHeader>
        <h1 className="flex-1 truncate text-sm font-medium">MCP servers</h1>
        <NewMcpServerDialog />
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 sm:p-6">
          <p className="text-sm text-muted-foreground">
            Servers that give agents tools over the Model Context Protocol. Tokens are saved encrypted. Agents cannot use these servers yet.
          </p>
          {error !== null && <LoadError error={error} onRetry={refresh} />}
          {status === 'loading' && (
            <div role="status" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <span className="sr-only">Loading MCP servers</span>
              <Skeleton className="h-32" />
              <Skeleton className="h-32" />
            </div>
          )}
          {status === 'ready' && servers.length === 0 && (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <PlugIcon />
                </EmptyMedia>
                <EmptyTitle>No MCP servers yet</EmptyTitle>
                <EmptyDescription>Add the first one with New MCP server.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
          <ul aria-label="MCP servers" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {servers.map((server) => (
              <li key={server.id} className="min-w-0">
                <McpServerCard server={server} />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
}
