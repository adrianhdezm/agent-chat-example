import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { useAccessTokenList, useAccessTokenListActions } from '~/state/access-token-list/access-token-list.context';
import { AccessTokenListProvider } from '~/state/access-token-list/access-token-list.provider';

import { accessTokenOf, stubApi } from '../utils/stub-api';
import { OfflineConnection } from '../utils/stub-contexts';

const github = accessTokenOf(1, 'github');
const input = { name: github.name, value: 'abc' };
const onDone = vi.fn();

function Screen() {
  const { tokens } = useAccessTokenList();
  const { create, change, remove } = useAccessTokenListActions();
  return (
    <>
      <button onClick={() => void create(input).then(onDone)}>Create</button>
      <button onClick={() => void change(github.id, { name: 'code' }).then(onDone)}>Change</button>
      <button onClick={() => void remove(github.id).then(onDone)}>Delete</button>
      <output>{tokens.map(({ name }) => name).join(', ')}</output>
    </>
  );
}

const Providers = ({ children }: { readonly children: ReactNode }) => (
  <OfflineConnection>
    <AccessTokenListProvider>{children}</AccessTokenListProvider>
  </OfflineConnection>
);

const shown = () => page.getByRole('status').element().textContent;
const click = (name: string) => page.getByRole('button', { name }).click();

describe('access-token-list-provider', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    onDone.mockClear();
  });

  it('creates a token, changes it and deletes it, and shows what the server answers each time', async () => {
    // Arrange
    const requests = stubApi();
    await render(<Screen />, { wrapper: Providers });

    // Act and assert
    await click('Create');
    requests[0]?.answer(github, 201);
    await expect.poll(shown).toBe('github');
    await click('Change');
    requests[1]?.answer({ ...github, name: 'code' });
    await expect.poll(shown).toBe('code');
    await click('Delete');
    requests[2]?.answer();
    await expect.poll(shown).toBe('');
    const path = `/api/access-tokens/${github.id}`;
    expect(requests.map(({ request }) => request)).toEqual(['POST /api/access-tokens', `PATCH ${path}`, `DELETE ${path}`]);
  });

  it.each([
    ['what the server says of a refusal', 409, 'There is already a token named github', 'There is already a token named github'],
    ['its own words for a failure', 500, 'Internal Server Error', 'Could not save the token']
  ])('answers a save with %s', async (_case, status, message, expected) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const requests = stubApi();
    await render(<Screen />, { wrapper: Providers });

    await click('Create');
    requests[0]?.answer({ status: 'error', message }, status);

    await vi.waitFor(() => {
      expect(onDone).toHaveBeenCalledExactlyOnceWith({ ok: false, message: expected });
    });
  });
});
