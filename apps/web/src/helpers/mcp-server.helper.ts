import type { AccessToken, Agent, McpServerRequest } from '@cortex/protocol';

import { tokensIn } from '~/helpers/access-token.helper';

/** What a card says of a server's headers: how many there are, or that a token it is sent has to be entered again. Nothing without any. */
export function describeHeaders(server: McpServerRequest, tokens: readonly AccessToken[]): string | null {
  if (tokensIn(server, tokens).some(({ isReadable }) => !isReadable)) {
    return 'Token to enter again';
  }
  const { headers } = server;
  if (headers.length === 0) {
    return null;
  }
  return headers.length === 1 ? '1 header' : `${String(headers.length)} headers`;
}

/** Which agents lose a server that is deleted. */
export function describeHolders(serverId: string, agents: readonly Pick<Agent, 'name' | 'mcpServerIds'>[]): string {
  const holders = agents.filter(({ mcpServerIds }) => mcpServerIds.includes(serverId)).map(({ name }) => name);
  return holders.length === 0 ? 'No agent has it.' : `${holders.join(', ')} can no longer use it, from that moment on.`;
}
