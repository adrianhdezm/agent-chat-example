import type { McpServer } from '@cortex/protocol';

import type { McpServerModel } from './mcp-server.schema.ts';

/** An MCP server as the protocol has it: of its token, only whether there is one. */
export function toMcpServer({ id, name, url, createdAt, updatedAt }: McpServerModel, hasToken: boolean): McpServer {
  return { id, name, url, hasToken, createdAt: createdAt.toISOString(), updatedAt: updatedAt.toISOString() };
}
