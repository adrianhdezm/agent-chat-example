import { type McpServer, type McpServerChanges, type NewMcpServer, mcpServerSchema } from '@cortex/protocol';

import { type HttpClient, httpClient } from '~/lib/http-client';

/** What can be asked about MCP servers. */
export class McpServerService {
  readonly #http: HttpClient;

  constructor(http: HttpClient = httpClient) {
    this.#http = http;
  }

  list(): Promise<McpServer[]> {
    return this.#http.get('/api/mcp-servers', mcpServerSchema.array());
  }

  create(input: NewMcpServer): Promise<McpServer> {
    return this.#http.post('/api/mcp-servers', mcpServerSchema, input);
  }

  update(serverId: string, changes: McpServerChanges): Promise<McpServer> {
    return this.#http.patch(`/api/mcp-servers/${serverId}`, mcpServerSchema, changes);
  }

  delete(serverId: string): Promise<void> {
    return this.#http.delete(`/api/mcp-servers/${serverId}`);
  }
}
