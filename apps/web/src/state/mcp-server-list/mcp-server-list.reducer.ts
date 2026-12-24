import type { McpServer } from '@cortex/protocol';

/** The MCP servers there are. */
export interface McpServerListState {
  /** Whether the server's servers are in. */
  readonly status: 'loading' | 'ready' | 'failed';
  /** By name. */
  readonly servers: readonly McpServer[];
  /** Why they could not be loaded, when the status is `failed`. */
  readonly error: string | null;
}

export type McpServerListAction =
  | { readonly type: 'loaded'; readonly servers: readonly McpServer[] }
  | { readonly type: 'saved'; readonly server: McpServer }
  | { readonly type: 'deleted'; readonly serverId: string }
  | { readonly type: 'failed'; readonly error: string };

export const emptyMcpServerList: McpServerListState = { status: 'loading', servers: [], error: null };

/** Their names have only lowercase letters, digits and hyphens, so the order is the same everywhere. */
function byName(one: McpServer, other: McpServer): number {
  return one.name < other.name ? -1 : Number(one.name > other.name);
}

/** Once the servers are in, they stay as they are when they cannot be read again. */
export function mcpServerListReducer(state: McpServerListState, action: McpServerListAction): McpServerListState {
  switch (action.type) {
    case 'loaded':
      return { status: 'ready', servers: action.servers.toSorted(byName), error: null };
    case 'saved': {
      const others = state.servers.filter(({ id }) => id !== action.server.id);
      return { ...state, servers: [...others, action.server].toSorted(byName) };
    }
    case 'deleted':
      return { ...state, servers: state.servers.filter(({ id }) => id !== action.serverId) };
    case 'failed':
      return state.status === 'ready' ? state : { ...state, status: 'failed', error: action.error };
  }
}
