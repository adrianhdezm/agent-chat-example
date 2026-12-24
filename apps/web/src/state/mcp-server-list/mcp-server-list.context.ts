import type { McpServer, McpServerChanges, NewMcpServer } from '@cortex/protocol';

import type { ActionResult } from '~/lib/action-result';
import { createStateContext } from '~/state/create-state-context';
import type { McpServerListState } from '~/state/mcp-server-list/mcp-server-list.reducer';

/**
 * What changes the MCP servers. The same functions for as long as the provider is there. Each says how it ended; the provider has shown
 * why it failed, but for `refresh`, whose list says it, and `create` and `change`, whose form does.
 */
export interface McpServerListActions {
  readonly refresh: () => Promise<ActionResult>;
  readonly create: (input: NewMcpServer) => Promise<ActionResult<McpServer>>;
  readonly change: (serverId: string, changes: McpServerChanges) => Promise<ActionResult<McpServer>>;
  readonly remove: (serverId: string) => Promise<ActionResult>;
}

/** The MCP servers, from the nearest `McpServerListProvider`. */
export const [McpServerListContext, useMcpServerList] = createStateContext<McpServerListState>('useMcpServerList', 'McpServerListProvider');

/** What changes them, from the same provider. */
export const [McpServerListActionsContext, useMcpServerListActions] = createStateContext<McpServerListActions>(
  'useMcpServerListActions',
  'McpServerListProvider'
);
