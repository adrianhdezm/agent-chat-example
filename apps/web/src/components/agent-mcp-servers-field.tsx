import { FieldHelp } from '~/components/field-help';
import { PickList } from '~/components/pick-list';
import { withTokenNames } from '~/helpers/access-token.helper';
import { useAccessTokenList } from '~/state/access-token-list/access-token-list.context';
import { useMcpServerList } from '~/state/mcp-server-list/mcp-server-list.context';

interface AgentMcpServersFieldProps {
  /** The ids of the MCP servers the agent has. */
  readonly mcpServerIds: readonly string[];
  readonly onEdit: (mcpServerIds: readonly string[]) => void;
}

/** Which of the MCP servers there are an agent has: each can be given to it or taken from it. */
export function AgentMcpServersField({ mcpServerIds, onEdit }: AgentMcpServersFieldProps) {
  const { status, servers } = useMcpServerList();
  const { tokens } = useAccessTokenList();
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="sr-only">MCP servers</legend>
      <div className="flex items-center gap-1">
        <span aria-hidden="true" className="text-sm font-medium">
          MCP servers
        </span>
        <FieldHelp about="MCP servers">
          Changes reach the threads that have begun: a server you add is there from the next turn, and one you take away is gone at once.
        </FieldHelp>
      </div>
      <p className="text-sm text-muted-foreground">The agent uses their tools without asking.</p>
      {status === 'loading' && <p className="text-sm text-muted-foreground">Loading the MCP servers…</p>}
      {status === 'failed' && <p className="text-sm text-muted-foreground">The MCP servers could not be loaded.</p>}
      {status === 'ready' && servers.length === 0 && (
        <p className="text-sm text-muted-foreground">There are none yet. Add one under MCP servers, in the sidebar.</p>
      )}
      {servers.length > 0 && (
        <PickList
          name="mcpServers"
          items={servers.map(({ id, name, url }) => ({ id, name, description: withTokenNames(url, tokens) }))}
          pickedIds={mcpServerIds}
          onPick={onEdit}
        />
      )}
    </fieldset>
  );
}
