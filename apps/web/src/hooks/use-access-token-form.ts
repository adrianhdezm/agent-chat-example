import type { AccessToken } from '@cortex/protocol';

import { type AccessTokenFieldValues, fieldsOf, readNewToken, readTokenChanges } from '~/helpers/access-token-form.helper';
import { type Form, useForm } from '~/hooks/use-form';
import { failed } from '~/lib/action-result';
import { useAccessTokenListActions } from '~/state/access-token-list/access-token-list.context';

/** The form that makes a token, or changes the one given. `onSaved` is told of it once it is saved. */
export function useAccessTokenForm(token: AccessToken | undefined, onSaved: (saved: AccessToken) => void): Form<AccessTokenFieldValues> {
  const { create, change } = useAccessTokenListActions();

  const createFrom = async (fields: AccessTokenFieldValues) => {
    const input = readNewToken(fields);
    return typeof input === 'string' ? failed(input) : create(input);
  };

  const changeFrom = async (fields: AccessTokenFieldValues, tokenId: string) => {
    const changes = readTokenChanges(fields);
    return typeof changes === 'string' ? failed(changes) : change(tokenId, changes);
  };

  return useForm(fieldsOf(token), async (fields) => {
    const result = await (token ? changeFrom(fields, token.id) : createFrom(fields));
    if (!result.ok) {
      return result.message;
    }
    onSaved(result.value);
    return undefined;
  });
}
