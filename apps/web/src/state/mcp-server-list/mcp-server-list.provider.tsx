import { type ReactNode, useCallback, useMemo, useReducer } from 'react';

import type { McpServer, McpServerChanges, NewMcpServer, ServerEvent } from '@cortex/protocol';

import { type ActionResult, failed, succeeded } from '~/lib/action-result';
import { showError } from '~/lib/error-toast';
import { HttpError } from '~/lib/http-error';
import { refreshList } from '~/lib/refresh-lists';
import { McpServerService } from '~/services/mcp-server.service';
import { McpServerListActionsContext, McpServerListContext } from '~/state/mcp-server-list/mcp-server-list.context';
import { emptyMcpServerList, mcpServerListReducer } from '~/state/mcp-server-list/mcp-server-list.reducer';
import { useServerEvent } from '~/state/server-connection/server-connection.context';
import { useListRefresh } from '~/state/use-list-refresh';

/** The events after which the MCP servers are read again. */
const REFRESH_EVENTS: readonly ServerEvent['type'][] = ['connected', 'mcp_servers_changed'];

const mcpServerService = new McpServerService();

async function loadMcpServers() {
  const servers = await mcpServerService.list();
  return { type: 'loaded' as const, servers };
}

/** Holds the MCP servers and the requests that change them, and reads them again when the server says they changed. */
export function McpServerListProvider({ children }: { readonly children: ReactNode }) {
  const [state, dispatch] = useReducer(mcpServerListReducer, emptyMcpServerList);
  const { refresh, markChanged } = useListRefresh(loadMcpServers, dispatch, 'Could not load the MCP servers');

  useServerEvent((event) => {
    if (REFRESH_EVENTS.includes(event.type)) {
      void refreshList({ status: state.status, refresh });
    }
  });

  // Its form says why it could not, so it shows no toast.
  const save = useCallback(
    async (request: Promise<McpServer>): Promise<ActionResult<McpServer>> => {
      try {
        const server = await request;
        markChanged();
        dispatch({ type: 'saved', server });
        return succeeded(server);
      } catch (err) {
        console.error('Could not save the MCP server', err);
        return failed(err instanceof HttpError && err.status < 500 ? err.message : 'Could not save the MCP server');
      }
    },
    [markChanged]
  );

  const create = useCallback((input: NewMcpServer) => save(mcpServerService.create(input)), [save]);

  const change = useCallback((serverId: string, changes: McpServerChanges) => save(mcpServerService.update(serverId, changes)), [save]);

  const remove = useCallback(
    async (serverId: string) => {
      try {
        await mcpServerService.delete(serverId);
        markChanged();
        dispatch({ type: 'deleted', serverId });
        return succeeded();
      } catch (err) {
        console.error('Could not delete the MCP server', err);
        showError('Could not delete the MCP server');
        return failed('Could not delete the MCP server');
      }
    },
    [markChanged]
  );

  const actions = useMemo(() => ({ refresh, create, change, remove }), [refresh, create, change, remove]);

  return (
    <McpServerListContext value={state}>
      <McpServerListActionsContext value={actions}>{children}</McpServerListActionsContext>
    </McpServerListContext>
  );
}
