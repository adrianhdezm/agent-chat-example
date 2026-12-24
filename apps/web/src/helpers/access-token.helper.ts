import type { AccessToken, McpServer } from '@cortex/protocol';

/** The MCP servers with a header that includes the token. */
export function serversWithToken(tokenId: string, servers: readonly McpServer[]): readonly McpServer[] {
  return servers.filter(({ headers }) => headers.some((header) => header.tokenId === tokenId));
}

/** What uses a token, as `Used by github, tracker`. */
export function describeUse(servers: readonly Pick<McpServer, 'name'>[]): string {
  return servers.length === 0 ? 'Not used yet' : `Used by ${servers.map(({ name }) => name).join(', ')}`;
}

/** The names of the tokens the headers include, of those there are, each once. */
export function tokensIn(headers: readonly { readonly tokenId: string | null }[], tokens: readonly AccessToken[]): readonly AccessToken[] {
  return tokens.filter(({ id }) => headers.some(({ tokenId }) => tokenId === id));
}
