import { PlugIcon, Trash2Icon } from 'lucide-react';
import { type SubmitEvent, useId, useReducer } from 'react';
import { Link, Navigate, useParams } from 'react-router';

import type { McpServer } from '@cortex/protocol';

import { ConfirmDestructive } from '~/components/confirm-destructive';
import { FormActions } from '~/components/form-actions';
import { LoadError } from '~/components/load-error';
import { McpServerFields } from '~/components/mcp-server-fields';
import { NoticePage } from '~/components/notice';
import { PageHeader } from '~/components/page-header';
import { McpServerNotFoundPicture } from '~/components/pictures';
import { Button, buttonVariants } from '~/components/ui/button';
import { Skeleton } from '~/components/ui/skeleton';
import { UnsavedChangesGuard } from '~/components/unsaved-changes-guard';
import { withTokenNames } from '~/helpers/access-token.helper';
import { describeHolders } from '~/helpers/mcp-server.helper';
import { useMcpServerForm } from '~/hooks/use-mcp-server-form';
import { MCP_SERVERS_PATH } from '~/paths';
import { useAccessTokenList } from '~/state/access-token-list/access-token-list.context';
import { useAgentList } from '~/state/agent-list/agent-list.context';
import { useMcpServerList, useMcpServerListActions } from '~/state/mcp-server-list/mcp-server-list.context';

/** The form that changes the server. */
function EditMcpServer({ server }: { readonly server: McpServer }) {
  const { fields, isChanged, status, error, edit, discard, submit } = useMcpServerForm(server);

  const handleSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    void submit();
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <McpServerFields server={server} fields={fields} onEdit={edit} />
      <FormActions status={status} error={error} isChanged={isChanged} discard={discard} />
      <UnsavedChangesGuard isChanged={isChanged} what="MCP server" />
    </form>
  );
}

/** Apart from the rest, at the end: what it does cannot be undone. */
function DeleteSection({ server }: { readonly server: McpServer }) {
  const { remove } = useMcpServerListActions();
  const { agents } = useAgentList();
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="mt-4 flex flex-col gap-3 rounded-xl border border-destructive/40 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
    >
      <div className="text-sm">
        <h2 id={titleId} className="font-medium">
          Delete this MCP server
        </h2>
        <p className="text-muted-foreground">{describeHolders(server.id, agents)} The tokens in its headers stay.</p>
      </div>
      <ConfirmDestructive
        trigger={<Button variant="destructive" className="self-start sm:self-auto" />}
        title={`Delete ${server.name}?`}
        description={`The server and its headers are deleted for good. ${describeHolders(server.id, agents)}`}
        onConfirm={() => void remove(server.id)}
      >
        <Trash2Icon /> Delete MCP server
      </ConfirmDestructive>
    </section>
  );
}

function McpServerDetails({ server }: { readonly server: McpServer }) {
  const { tokens } = useAccessTokenList();
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-4 sm:p-6">
      <div className="flex items-center gap-3">
        <PlugIcon aria-hidden="true" className="size-8 shrink-0 text-muted-foreground" />
        <div className="min-w-0">
          <h1 className="truncate font-mono text-lg font-medium">{server.name}</h1>
          <p className="truncate text-sm text-muted-foreground">{withTokenNames(server.url, tokens)}</p>
        </div>
      </div>
      <EditMcpServer server={server} />
      <DeleteSection server={server} />
    </div>
  );
}

/** An MCP server's own page, where it is changed and deleted. One that is deleted while it is open leads back to the others. */
export function McpServerPage() {
  const { serverId } = useParams();
  const { status, servers, error } = useMcpServerList();
  const { refresh } = useMcpServerListActions();
  const server = servers.find(({ id }) => id === serverId);
  // Tells a server that was here until now from one that never was.
  const [shownId, setShownId] = useReducer((_shownId: string | null, next: string) => next, null);
  if (server && server.id !== shownId) {
    setShownId(server.id);
  }
  if (!server && status === 'ready') {
    return serverId === shownId ? (
      <Navigate to={MCP_SERVERS_PATH} replace />
    ) : (
      <NoticePage
        picture={<McpServerNotFoundPicture />}
        title="MCP server not found"
        description="It may have been deleted, or the link is wrong."
      >
        <Link to={MCP_SERVERS_PATH} className={buttonVariants()}>
          See all MCP servers
        </Link>
      </NoticePage>
    );
  }
  return (
    <>
      <PageHeader>
        <nav aria-label="Breadcrumb" className="min-w-0 flex-1 truncate text-sm">
          <Link to={MCP_SERVERS_PATH} className="text-muted-foreground hover:text-foreground">
            MCP servers
          </Link>
          {server && <span aria-current="page"> / {server.name}</span>}
        </nav>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {server && <McpServerDetails key={server.id} server={server} />}
        {!server && status === 'loading' && (
          <div role="status" className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4 sm:p-6">
            <span className="sr-only">Loading the MCP server</span>
            <Skeleton className="h-10 w-48" />
            <Skeleton className="h-64" />
          </div>
        )}
        {!server && error !== null && <LoadError error={error} onRetry={refresh} className="mx-auto mt-6 max-w-2xl" />}
      </div>
    </>
  );
}
