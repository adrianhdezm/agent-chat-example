import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import type { PullRequest, PullRequestPush } from '@cortex/protocol';

import { type ActionResult, succeeded } from '~/lib/action-result';
import { ThreadPage } from '~/pages/thread.page';

import { PageFrame } from '../utils/page-frame';
import { changedFileOf, repositoryDiffOf } from '../utils/stub-api';
import { StubContexts, type ThreadPullRequestsStub } from '../utils/stub-contexts';

const first: PullRequestPush = {
  repository: 'api',
  githubName: 'acme/api',
  pullRequestId: null,
  number: null,
  title: 'Change the readme',
  commit: 'a'.repeat(40),
  commitCount: 2
};
const pullRequestOf = (number: number, changes: Partial<PullRequest> = {}): PullRequest => ({
  repository: 'api',
  githubName: 'acme/api',
  number,
  title: `Title ${String(number)}`,
  url: `https://github.com/acme/api/pull/${String(number)}`,
  state: 'ready',
  ...changes
});

function Screen(pullRequests: Partial<ThreadPullRequestsStub>) {
  const diffs = [repositoryDiffOf('api', [changedFileOf('a.ts')])];
  return (
    <StubContexts open={{ threadId: 'a' }} changes={{ threadId: 'a', status: 'ready', diffs }} pullRequests={pullRequests}>
      <PageFrame>
        <ThreadPage />
      </PageFrame>
    </StubContexts>
  );
}

describe('pull-requests-button', () => {
  const create = page.getByRole('button', { name: 'Create PR', exact: true });
  const items = page.getByRole('menuitem');
  afterEach(async () => {
    await page.viewport(1280, 720);
  });

  it('is right of the changes button once something is committed, says what it opens, and opens it once', async () => {
    const { promise, resolve } = Promise.withResolvers<ActionResult>();
    const push = vi.fn(() => promise);
    const screen = await render(<Screen push={push} />);
    const changes = page.getByRole('button', { name: /^1 file/ });
    await expect.element(changes).toBeVisible();
    await expect.element(create).not.toBeInTheDocument();

    await screen.rerender(<Screen pushes={[first]} push={push} />);
    expect(create.element().getBoundingClientRect().left).toBeGreaterThan(changes.element().getBoundingClientRect().right);
    await create.hover();
    await expect.element(page.getByText('Pushes 2 commits to acme/api')).toBeVisible();
    await expect.element(page.getByText('Change the readme')).toBeVisible();
    await create.click();

    expect(push).toHaveBeenCalledExactlyOnceWith(first);
    await expect.element(create).toBeDisabled();
    resolve(succeeded());
    await expect.element(create).toBeEnabled();
  });

  it('says how far the only one is, leads to it, and pushes what is committed since', async () => {
    const later = { ...first, pullRequestId: crypto.randomUUID(), number: 7, commitCount: 1 };
    const [push, refresh] = [vi.fn(() => Promise.resolve(succeeded())), vi.fn(() => Promise.resolve(succeeded()))];
    await render(<Screen opened={[pullRequestOf(7, { state: 'draft' })]} pushes={[later]} push={push} refresh={refresh} />);

    await page.getByRole('button', { name: /^#7 Draft.*There are commits to push$/ }).click();

    expect(refresh).toHaveBeenCalledOnce();
    await expect.element(items.nth(0)).toHaveAttribute('href', 'https://github.com/acme/api/pull/7');
    await expect.element(items.nth(0)).toMatchTextContent(/Title 7.*acme\/api #7.*Draft/);
    await items.nth(1).click();
    expect(push).toHaveBeenCalledExactlyOnceWith(later);
  });

  it('lists several, each with how far it is, and says when that is not up to date', async () => {
    const opened = [
      pullRequestOf(9, { state: 'ready' }),
      pullRequestOf(8, { state: 'closed' }),
      pullRequestOf(7, { state: 'merged' }),
      pullRequestOf(3, { repository: 'web', githubName: 'acme/web', url: 'https://github.com/acme/web/pull/3', state: 'draft' })
    ];
    await render(<Screen opened={opened} error="GitHub took too long." />);

    await page.getByRole('button', { name: '4 PRs', exact: true }).click();

    await expect.element(items.nth(3)).toMatchTextContent(/Title 3.*acme\/web #3.*Draft/);
    expect(items.elements().map((item) => /Ready|Closed|Merged|Draft/.exec(item.textContent)?.[0])).toEqual([
      'Ready',
      'Closed',
      'Merged',
      'Draft'
    ]);
    await expect.element(page.getByText('As they were last. GitHub took too long.')).toBeVisible();
  });

  it('lets the user choose when several repositories have commits and none a pull request', async () => {
    const push = vi.fn(() => Promise.resolve(succeeded()));
    const other = { ...first, repository: 'web', githubName: 'acme/web', title: 'Change the page' };
    await render(<Screen pushes={[first, other]} push={push} />);

    await create.click();
    expect(push).not.toHaveBeenCalled();
    await page.getByRole('menuitem', { name: /Create PR: Change the page/ }).click();

    expect(push).toHaveBeenCalledExactlyOnceWith(other);
  });

  it('stays on the screen of a phone, with its list', async () => {
    await page.viewport(390, 800);
    await render(<Screen opened={[pullRequestOf(7), pullRequestOf(6, { title: 'A long title '.repeat(20) })]} />);

    const button = page.getByRole('button', { name: '2 PRs' });
    await button.click();
    await expect.element(items.nth(1)).toBeVisible();

    expect(button.element().getBoundingClientRect().right).toBeLessThanOrEqual(390);
    expect(page.getByRole('menu').element().getBoundingClientRect().right).toBeLessThanOrEqual(390);
    expect(document.documentElement.scrollWidth).toBe(390);
  });
});
