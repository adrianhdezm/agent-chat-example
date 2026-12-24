import type { McpServer } from '@cortex/protocol';

import type { McpServerModel } from './mcp-server.schema.ts';

/** An MCP server as the protocol has it. */
export function toMcpServer({ createdAt, updatedAt, ...server }: McpServerModel): McpServer {
  return { ...server, createdAt: createdAt.toISOString(), updatedAt: updatedAt.toISOString() };
}
