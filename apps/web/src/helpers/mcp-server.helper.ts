import type { AccessToken, McpServer } from '@cortex/protocol';

import { tokensIn } from '~/helpers/access-token.helper';

/** What a card says of a server's headers: how many there are, or that a token in one has to be entered again. Nothing without any. */
export function describeHeaders({ headers }: Pick<McpServer, 'headers'>, tokens: readonly AccessToken[]): string | null {
  if (tokensIn(headers, tokens).some(({ isReadable }) => !isReadable)) {
    return 'Token to enter again';
  }
  if (headers.length === 0) {
    return null;
  }
  return headers.length === 1 ? '1 header' : `${String(headers.length)} headers`;
}
