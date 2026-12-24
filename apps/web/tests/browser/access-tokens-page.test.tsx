import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';

import { failed, succeeded } from '~/lib/action-result';
import { AccessTokensPage } from '~/pages/access-tokens.page';

import { PageFrame } from '../utils/page-frame';
import { renderRoutes } from '../utils/render-routes';
import { accessTokenOf, mcpServerOf } from '../utils/stub-api';
import type { AccessTokenListStub } from '../utils/stub-contexts';
import { StubContexts } from '../utils/stub-contexts';

const work = accessTokenOf(1, 'github-work');
const old = { ...accessTokenOf(2, 'old'), isReadable: false };
const headers = [{ name: 'Authorization', text: 'Bearer', tokenId: work.id }];
const servers = [{ ...mcpServerOf(1, 'github'), headers }, { ...mcpServerOf(2, 'reviews'), headers }, mcpServerOf(3, 'tracker')];

const show = (accessTokens: Partial<AccessTokenListStub> = {}) =>
  renderRoutes([
    {
      path: '*',
      element: (
        <StubContexts mcpServers={{ servers }} accessTokens={{ tokens: [work, old], ...accessTokens }}>
          <PageFrame>
            <AccessTokensPage />
          </PageFrame>
        </StubContexts>
      )
    }
  ]);

const button = (name: string) => page.getByRole('button', { name, exact: true });
const field = (name: string) => page.getByLabelText(name, { exact: true });

describe('access-tokens-page', () => {
  it('shows each token with the servers that use it, and which has to be entered again', async () => {
    await show();

    await expect.element(page.getByRole('listitem').nth(0)).toHaveTextContent('github-workUsed by github, reviews');
    await expect.element(page.getByRole('listitem').nth(1)).toHaveTextContent('oldEnter it againNot used yet');
  });

  it('says nothing of how many there are while they load', async () => {
    await show({ tokens: [], status: 'loading' });

    await expect.element(page.getByRole('status')).toHaveTextContent('Loading tokens');
    expect(page.getByText('No tokens yet').elements()).toHaveLength(0);
  });

  it('says that there are none once the server said so', async () => {
    await show({ tokens: [] });

    await expect.element(page.getByText('No tokens yet')).toBeVisible();
  });

  it('makes a token from what was pasted, which is not shown', async () => {
    const create = vi.fn(() => Promise.resolve(succeeded(work)));
    await show({ create });

    await button('New token').click();
    await field('Name').fill('github-work');
    await expect.element(field('Token')).toHaveAttribute('type', 'password');
    await field('Token').fill(' abc ');
    await button('Create').click();

    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
    expect(create).toHaveBeenCalledExactlyOnceWith({ name: 'github-work', value: 'abc' });
  });

  it('stays in the dialog with why when the server refuses', async () => {
    await show({ create: () => Promise.resolve(failed('There is already a token named old')) });

    await button('New token').click();
    await field('Name').fill('old');
    await field('Token').fill('abc');
    await button('Create').click();

    await expect.element(page.getByRole('alert')).toHaveTextContent('There is already a token named old');
    await expect.element(field('Name')).toHaveValue('old');
  });

  it('replaces a token, and keeps the saved one when only its name changes', async () => {
    const change = vi.fn(() => Promise.resolve(succeeded(work)));
    await show({ change });

    await button('Change github-work').click();
    await expect.element(field('New token')).toHaveValue('');
    await field('Name').fill('github-home');
    await button('Save').click();
    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
    await button('Change github-work').click();
    await field('New token').fill('abc');
    await button('Save').click();
    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();

    expect(change.mock.calls).toEqual([
      [work.id, { name: 'github-home' }],
      [work.id, { name: 'github-work', value: 'abc' }]
    ]);
  });

  it('says which servers lose a header before a token is deleted', async () => {
    const remove = vi.fn(() => Promise.resolve(succeeded()));
    await show({ remove });

    await button('Delete github-work').click();
    const dialog = page.getByRole('alertdialog', { name: 'Delete github-work?' });
    await expect.element(dialog).toMatchTextContent(/Used by github, reviews/);
    expect(remove).not.toHaveBeenCalled();
    await dialog.getByRole('button', { name: 'Delete' }).click();

    expect(remove).toHaveBeenCalledExactlyOnceWith(work.id);
  });
});
