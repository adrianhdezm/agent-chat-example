import type { AccessToken, McpServerRequest } from '@cortex/protocol';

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
