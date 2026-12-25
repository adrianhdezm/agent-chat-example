import type { AccessToken, Agent, McpServerRequest } from '@cortex/protocol';

import { tokensIn } from '~/helpers/access-token.helper';
import { t } from '~/i18n/i18n';

/** What a card says of a server's headers: how many there are, or that a token it is sent has to be entered again. Nothing without any. */
export function describeHeaders(server: McpServerRequest, tokens: readonly AccessToken[]): string | null {
  if (tokensIn(server, tokens).some(({ isReadable }) => !isReadable)) {
    return t('mcp.tokenAgain');
  }
  const { headers } = server;
  return headers.length === 0 ? null : t('mcp.headerCount', { count: headers.length });
}

/** Which agents lose a server that is deleted. */
export function describeHolders(serverId: string, agents: readonly Pick<Agent, 'name' | 'mcpServerIds'>[]): string {
  const holders = agents.filter(({ mcpServerIds }) => mcpServerIds.includes(serverId)).map(({ name }) => name);
  return holders.length === 0 ? t('mcp.noHolders') : t('mcp.holders', { count: holders.length, names: holders.join(', ') });
}
