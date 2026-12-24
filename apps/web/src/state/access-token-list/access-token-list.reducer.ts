import type { AccessToken } from '@cortex/protocol';

/** The tokens there are. */
export interface AccessTokenListState {
  /** Whether the server's tokens are in. */
  readonly status: 'loading' | 'ready' | 'failed';
  /** By name. */
  readonly tokens: readonly AccessToken[];
  /** Why they could not be loaded, when the status is `failed`. */
  readonly error: string | null;
}

export type AccessTokenListAction =
  | { readonly type: 'loaded'; readonly tokens: readonly AccessToken[] }
  | { readonly type: 'saved'; readonly token: AccessToken }
  | { readonly type: 'deleted'; readonly tokenId: string }
  | { readonly type: 'failed'; readonly error: string };

export const emptyAccessTokenList: AccessTokenListState = { status: 'loading', tokens: [], error: null };

/** Their names have only lowercase letters, digits and hyphens, so the order is the same everywhere. */
function byName(one: AccessToken, other: AccessToken): number {
  return one.name < other.name ? -1 : Number(one.name > other.name);
}

/** Once the tokens are in, they stay as they are when they cannot be read again. */
export function accessTokenListReducer(state: AccessTokenListState, action: AccessTokenListAction): AccessTokenListState {
  switch (action.type) {
    case 'loaded':
      return { status: 'ready', tokens: action.tokens.toSorted(byName), error: null };
    case 'saved': {
      const others = state.tokens.filter(({ id }) => id !== action.token.id);
      return { ...state, tokens: [...others, action.token].toSorted(byName) };
    }
    case 'deleted':
      return { ...state, tokens: state.tokens.filter(({ id }) => id !== action.tokenId) };
    case 'failed':
      return state.status === 'ready' ? state : { ...state, status: 'failed', error: action.error };
  }
}
