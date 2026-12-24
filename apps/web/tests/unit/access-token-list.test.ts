import { describe, expect, it } from 'vitest';

import {
  type AccessTokenListState,
  accessTokenListReducer,
  emptyAccessTokenList
} from '~/state/access-token-list/access-token-list.reducer';

import { accessTokenOf } from '../utils/stub-api';

const tracker = accessTokenOf(1, 'tracker');
const github = accessTokenOf(2, 'github');
const ready = accessTokenListReducer(emptyAccessTokenList, { type: 'loaded', tokens: [tracker, github] });

const names = ({ tokens }: AccessTokenListState) => tokens.map(({ name }) => name);

describe('access-token-list', () => {
  it('lists the tokens by name, whether they were loaded or saved', () => {
    const added = accessTokenListReducer(ready, { type: 'saved', token: accessTokenOf(3, 'search') });

    expect(names(ready)).toEqual(['github', 'tracker']);
    expect(names(added)).toEqual(['github', 'search', 'tracker']);
  });

  it('puts a saved token in place of what it was', () => {
    const changed = accessTokenListReducer(ready, { type: 'saved', token: { ...tracker, name: 'issues', isReadable: false } });

    expect(changed.tokens.map(({ name, isReadable }) => [name, isReadable])).toEqual([
      ['github', true],
      ['issues', false]
    ]);
  });

  it('keeps the tokens when they cannot be loaded again, and says why when they never were', () => {
    expect(accessTokenListReducer(ready, { type: 'failed', error: 'No' })).toEqual(ready);
    expect(accessTokenListReducer(emptyAccessTokenList, { type: 'failed', error: 'No' })).toMatchObject({ status: 'failed', error: 'No' });
  });

  it('drops a deleted token', () => {
    expect(names(accessTokenListReducer(ready, { type: 'deleted', tokenId: tracker.id }))).toEqual(['github']);
  });
});
