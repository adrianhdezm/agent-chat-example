import { type ReactNode, useCallback, useMemo, useReducer } from 'react';

import type { AccessToken, AccessTokenChanges, NewAccessToken, ServerEvent } from '@cortex/protocol';

import { t } from '~/i18n/i18n';
import { type ActionResult, failed, succeeded } from '~/lib/action-result';
import { showError } from '~/lib/error-toast';
import { HttpError } from '~/lib/http-error';
import { AccessTokenService } from '~/services/access-token.service';
import { AccessTokenListActionsContext, AccessTokenListContext } from '~/state/access-token-list/access-token-list.context';
import { accessTokenListReducer, emptyAccessTokenList } from '~/state/access-token-list/access-token-list.reducer';
import { refreshList } from '~/state/refresh-lists';
import { useServerEvent } from '~/state/server-connection/server-connection.context';
import { useListRefresh } from '~/state/use-list-refresh';

/** The events after which the tokens are read again. */
const REFRESH_EVENTS: readonly ServerEvent['type'][] = ['connected', 'access_tokens_changed'];

const accessTokenService = new AccessTokenService();

async function loadAccessTokens() {
  const tokens = await accessTokenService.list();
  return { type: 'loaded' as const, tokens };
}

/** Holds the tokens and the requests that change them, and reads them again when the server says they changed. */
export function AccessTokenListProvider({ children }: { readonly children: ReactNode }) {
  const [state, dispatch] = useReducer(accessTokenListReducer, emptyAccessTokenList);
  const { refresh, markChanged } = useListRefresh(loadAccessTokens, dispatch, t('tokens.loadError'));

  useServerEvent((event) => {
    if (REFRESH_EVENTS.includes(event.type)) {
      void refreshList({ status: state.status, refresh });
    }
  });

  // Its form says why it could not, so it shows no toast.
  const save = useCallback(
    async (request: Promise<AccessToken>): Promise<ActionResult<AccessToken>> => {
      try {
        const token = await request;
        markChanged();
        dispatch({ type: 'saved', token });
        return succeeded(token);
      } catch (err) {
        console.error('Could not save the token', err);
        return failed(err instanceof HttpError && err.status < 500 ? err.message : t('tokens.saveError'));
      }
    },
    [markChanged]
  );

  const create = useCallback((input: NewAccessToken) => save(accessTokenService.create(input)), [save]);

  const change = useCallback((tokenId: string, changes: AccessTokenChanges) => save(accessTokenService.update(tokenId, changes)), [save]);

  const remove = useCallback(
    async (tokenId: string) => {
      try {
        await accessTokenService.delete(tokenId);
        markChanged();
        dispatch({ type: 'deleted', tokenId });
        return succeeded();
      } catch (err) {
        console.error('Could not delete the token', err);
        // As that it is in the address of a server.
        const message = err instanceof HttpError && err.status < 500 ? err.message : t('tokens.deleteError');
        showError(message);
        return failed(message);
      }
    },
    [markChanged]
  );

  const actions = useMemo(() => ({ refresh, create, change, remove }), [refresh, create, change, remove]);

  return (
    <AccessTokenListContext value={state}>
      <AccessTokenListActionsContext value={actions}>{children}</AccessTokenListActionsContext>
    </AccessTokenListContext>
  );
}
