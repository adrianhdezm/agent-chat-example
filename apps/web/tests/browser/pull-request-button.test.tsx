import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import type { PullRequest, RepositoryDiff } from '@cortex/protocol';

import { type ActionResult, succeeded } from '~/lib/action-result';
import { ThreadPage } from '~/pages/thread.page';

import { PageFrame } from '../utils/page-frame';
import { changedFileOf, repositoryDiffOf } from '../utils/stub-api';
import { StubContexts, type ThreadChangesStub } from '../utils/stub-contexts';

const possible: PullRequest = {
  proposalId: null,
  title: 'Change the readme',
  githubName: 'acme/api',
  opened: null,
  commit: 'a'.repeat(40),
  unpushedCount: 2
};
const opened = { number: 7, url: 'https://github.com/acme/api/pull/7' };
const of = (name: string, pullRequest: PullRequest | null): RepositoryDiff =>
  repositoryDiffOf(name, [changedFileOf('a.ts')], { pullRequest });

function Screen({ diffs, ...changes }: Partial<ThreadChangesStub>) {
  return (
    <StubContexts open={{ threadId: 'a' }} changes={{ threadId: 'a', status: 'ready', diffs: diffs ?? [], ...changes }}>
      <PageFrame>
        <ThreadPage />
      </PageFrame>
    </StubContexts>
  );
}

describe('pull-request-button', () => {
  const create = page.getByRole('button', { name: 'Create PR', exact: true });

  it('is right of the changes button once there can be one, says what it is, and opens it once', async () => {
    const { promise, resolve } = Promise.withResolvers<ActionResult>();
    const pushPullRequest = vi.fn(() => promise);
    const screen = await render(<Screen diffs={[of('api', null)]} pushPullRequest={pushPullRequest} />);
    const changes = page.getByRole('button', { name: /^1 file/ });
    await expect.element(changes).toBeVisible();
    await expect.element(create).not.toBeInTheDocument();

    await screen.rerender(<Screen diffs={[of('api', possible)]} pushPullRequest={pushPullRequest} />);
    expect(create.element().getBoundingClientRect().left).toBeGreaterThan(changes.element().getBoundingClientRect().right);
    await create.hover();
    await expect.element(page.getByText('Pushes 2 commits to acme/api')).toBeVisible();
    await expect.element(page.getByText('Change the readme')).toBeVisible();
    await create.click();

    expect(pushPullRequest).toHaveBeenCalledExactlyOnceWith({ ...possible, repository: 'api' });
    await expect.element(create).toBeDisabled();
    resolve(succeeded());
    await expect.element(create).toBeEnabled();
  });

  it('leads to it once it is open, and pushes what is committed since', async () => {
    const pushPullRequest = vi.fn(() => Promise.resolve(succeeded()));
    const screen = await render(
      <Screen diffs={[of('api', { ...possible, opened, unpushedCount: 0 })]} pushPullRequest={pushPullRequest} />
    );
    await expect.element(page.getByRole('link', { name: '#7 on GitHub' })).toHaveAttribute('href', opened.url);
    await expect.element(create).not.toBeInTheDocument();
    await expect.element(page.getByRole('button', { name: /^Push/ })).not.toBeInTheDocument();

    await screen.rerender(<Screen diffs={[of('api', { ...possible, opened, unpushedCount: 1 })]} pushPullRequest={pushPullRequest} />);
    await page.getByRole('button', { name: 'Push 1 commit' }).click();

    expect(pushPullRequest).toHaveBeenCalledOnce();
  });

  it('says of which repository it is when there are several, and stays on the screen of a phone', async () => {
    const diffs = [of('api', possible), of('web', { ...possible, opened })];
    const screen = await render(<Screen diffs={diffs} />);
    await expect.element(page.getByRole('button', { name: 'Create PR api' })).toBeVisible();
    await expect.element(page.getByRole('link', { name: '#7 web on GitHub' })).toBeVisible();

    await page.viewport(390, 800);
    await screen.rerender(<Screen diffs={[of('api', possible)]} />);

    expect(create.element().getBoundingClientRect().right).toBeLessThanOrEqual(390);
    expect(document.documentElement.scrollWidth).toBe(390);
    await page.viewport(1280, 720);
  });
});
