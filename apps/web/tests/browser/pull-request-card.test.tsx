import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import type { PullRequest } from '@cortex/protocol';

import { type ActionResult, succeeded } from '~/lib/action-result';
import { ThreadPage } from '~/pages/thread.page';

import { PageFrame } from '../utils/page-frame';
import { repositoryDiffOf } from '../utils/stub-api';
import { StubContexts, type ThreadChangesStub } from '../utils/stub-contexts';

const proposed: PullRequest = {
  id: '00000000-0000-4000-8000-000000000001',
  title: 'Change the readme',
  body: 'As it was **wrong**. <img src=x>',
  githubName: 'acme/api',
  base: 'main',
  opened: null,
  commit: 'a'.repeat(40),
  unpushedCount: 2
};
const opened = { number: 7, url: 'https://github.com/acme/api/pull/7' };

function Screen({ pullRequest, ...changes }: { readonly pullRequest: PullRequest | null } & Partial<ThreadChangesStub>) {
  return (
    <StubContexts
      open={{ threadId: 'a' }}
      changes={{ threadId: 'a', status: 'ready', diffs: [repositoryDiffOf('api', [], { pullRequest })], ...changes }}
    >
      <PageFrame>
        <ThreadPage />
      </PageFrame>
    </StubContexts>
  );
}

describe('pull-request-card', () => {
  const card = page.getByRole('region', { name: 'Pull request: Change the readme' });

  it('shows what is proposed, and pushes and opens it as shown, once', async () => {
    const { promise, resolve } = Promise.withResolvers<ActionResult>();
    const pushPullRequest = vi.fn(() => promise);
    await render(<Screen pullRequest={proposed} pushPullRequest={pushPullRequest} />);
    await expect.element(card).toMatchTextContent(/2 commits into main of acme\/api. Not on GitHub yet./);
    await expect.element(card.getByText('wrong')).toBeVisible();
    expect(card.element().querySelector('img')).toBeNull();

    const button = card.getByRole('button', { name: 'Push and open' });
    await button.click();

    expect(pushPullRequest).toHaveBeenCalledExactlyOnceWith(proposed);
    await expect.element(button).toBeDisabled();
    resolve(succeeded());
    await expect.element(button).toBeEnabled();
  });

  it('can be dismissed until it is open', async () => {
    const dismissPullRequest = vi.fn(() => Promise.resolve(succeeded()));
    const screen = await render(<Screen pullRequest={proposed} dismissPullRequest={dismissPullRequest} />);
    await card.getByRole('button', { name: 'Dismiss' }).click();
    expect(dismissPullRequest).toHaveBeenCalledExactlyOnceWith(proposed.id);

    await screen.rerender(<Screen pullRequest={{ ...proposed, opened, unpushedCount: 0 }} />);

    await expect.element(card.getByRole('link', { name: '#7 on GitHub' })).toHaveAttribute('href', opened.url);
    expect(card.getByRole('button').elements()).toEqual([]);
  });

  it('pushes what is committed once it is open', async () => {
    const pushPullRequest = vi.fn(() => Promise.resolve(succeeded()));
    await render(<Screen pullRequest={{ ...proposed, opened, unpushedCount: 1 }} pushPullRequest={pushPullRequest} />);

    await card.getByRole('button', { name: 'Push 1 commit' }).click();

    expect(pushPullRequest).toHaveBeenCalledOnce();
  });
});
