import type { AccessToken, AccessTokenChanges, NewAccessToken } from '@cortex/protocol';

import type { ActionResult } from '~/lib/action-result';
import type { AccessTokenListState } from '~/state/access-token-list/access-token-list.reducer';
import { createStateContext } from '~/state/create-state-context';

/**
 * What changes the tokens. The same functions for as long as the provider is there. Each says how it ended; the provider has shown
 * why it failed, but for `refresh`, whose list says it, and `create` and `change`, whose form does.
 */
export interface AccessTokenListActions {
  readonly refresh: () => Promise<ActionResult>;
  readonly create: (input: NewAccessToken) => Promise<ActionResult<AccessToken>>;
  readonly change: (tokenId: string, changes: AccessTokenChanges) => Promise<ActionResult<AccessToken>>;
  readonly remove: (tokenId: string) => Promise<ActionResult>;
}

/** The tokens, from the nearest `AccessTokenListProvider`. */
export const [AccessTokenListContext, useAccessTokenList] = createStateContext<AccessTokenListState>(
  'useAccessTokenList',
  'AccessTokenListProvider'
);

/** What changes them, from the same provider. */
export const [AccessTokenListActionsContext, useAccessTokenListActions] = createStateContext<AccessTokenListActions>(
  'useAccessTokenListActions',
  'AccessTokenListProvider'
);
