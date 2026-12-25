import { type AccessToken, type McpServer, type McpServerRequest, tokenIdsOf } from '@cortex/protocol';

import { t } from '~/i18n/i18n';

/** The MCP servers that are sent the token, in their address or a header. */
export function serversWithToken(tokenId: string, servers: readonly McpServer[]): readonly McpServer[] {
  return servers.filter((server) => tokenIdsOf(server).includes(tokenId));
}

function namesOf(servers: readonly Pick<McpServer, 'name'>[]): string {
  return servers.map(({ name }) => name).join(', ');
}

/** What uses a token, as `Used by github, tracker`. */
export function describeUse(servers: readonly Pick<McpServer, 'name'>[]): string {
  return servers.length === 0 ? t('tokens.unused') : t('tokens.usedBy', { names: namesOf(servers) });
}

/** What deleting a token does to the servers that are sent it. The server refuses it while one has it in its address. */
export function describeLoss(tokenId: string, users: readonly McpServer[]): string {
  const addressed = users.filter(({ url }) => tokenIdsOf({ url, headers: [] }).includes(tokenId));
  if (addressed.length > 0) {
    return t('tokens.lossInAddress', { names: namesOf(addressed) });
  }
  return users.length === 0 ? t('tokens.lossUnused') : t('tokens.lossUsed', { names: namesOf(users) });
}

/** The tokens a server is sent, of those there are, each once. */
export function tokensIn(server: McpServerRequest, tokens: readonly AccessToken[]): readonly AccessToken[] {
  const ids = tokenIdsOf(server);
  return tokens.filter(({ id }) => ids.includes(id));
}

/** An address as it is shown: with the names of its tokens, as `{github-work}`, where it has their ids. */
export function withTokenNames(url: string, tokens: readonly AccessToken[]): string {
  return tokens.reduce((shown, { id, name }) => shown.replaceAll(`{${id}}`, `{${name}}`), url);
}

/** An address as it is saved: with the ids of the tokens it names. A name no token has stays, and then the address is none. */
export function withTokenIds(url: string, tokens: readonly AccessToken[]): string {
  return tokens.reduce((typed, { id, name }) => typed.replaceAll(`{${name}}`, `{${id}}`), url);
}
