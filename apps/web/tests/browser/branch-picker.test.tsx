import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import type { Thread } from '@cortex/protocol';

import { BranchPicker } from '~/components/branch-picker';
import { MessageComposer } from '~/components/message-composer';
import type { OpenThreadContextValue } from '~/contexts/open-thread-context';

import { codex, defaultEnvironment, environmentOf, stubApi, threadOf } from '../utils/stub-api';
import { StubContexts } from '../utils/stub-contexts';

const shop = { ...environmentOf(2, 'Shop'), repositories: [{ fullName: 'me/app', folder: 'app', mainBranch: 'main' }] };
const plans = threadOf(1, 'Plans');

function Screen({ open, thread = plans }: { readonly open?: Partial<OpenThreadContextValue>; readonly thread?: Thread }) {
  return (
    <StubContexts
      threads={{ threads: [thread] }}
      open={{ threadId: thread.id, ...open }}
      environments={{ environments: [defaultEnvironment, shop] }}
    >
      <BranchPicker />
    </StubContexts>
  );
}

const picker = () => page.getByRole('combobox', { name: 'Branch' });

describe('branch-picker', () => {
  afterEach(async () => {
    vi.restoreAllMocks();
    await page.viewport(1280, 720);
  });

  it('starts on a new branch, and offers those there are', async () => {
    const requests = stubApi();
    const chooseBranch = vi.fn();
    await render(<Screen open={{ chosenEnvironmentId: shop.id, chooseBranch }} />);
    expect(picker().element().textContent).toContain('New branch');

    await picker().click();
    await expect.element(page.getByText('Loading branches…')).toBeVisible();
    expect(requests[0]?.request).toBe(`GET /api/environments/${shop.id}/branches`);
    requests[0]?.answer(['feat/one', 'feat/two']);
    await page.getByRole('option', { name: 'feat/two' }).click();

    expect(chooseBranch).toHaveBeenCalledExactlyOnceWith('feat/two');
  });

  it('says who is on a branch that other threads have open, and offers it once', async () => {
    const requests = stubApi();
    const chooseBranch = vi.fn();
    const at = { environment: { id: shop.id, name: 'Shop' }, workingCopyId: '00000000-0000-4000-8000-0000000000c1' };
    const reviewer = { id: codex.id, name: 'Reviewer', harness: 'codex' as const };
    const others = [
      { ...threadOf(2, 'Write'), ...at, branch: 'feat/one' },
      { ...threadOf(3, 'Review'), ...at, branch: 'feat/one', agent: reviewer },
      { ...threadOf(4, 'Begin'), ...at, branch: 'main', workingCopyId: '00000000-0000-4000-8000-0000000000c2' }
    ];
    await render(
      <StubContexts
        threads={{ threads: [plans, ...others] }}
        open={{ threadId: plans.id, chosenEnvironmentId: shop.id, chooseBranch }}
        environments={{ environments: [defaultEnvironment, shop] }}
      >
        <BranchPicker />
      </StubContexts>
    );

    await picker().click();
    await expect.poll(() => requests.length).toBe(1);
    requests[0]?.answer(['feat/one', 'feat/two']);

    await expect.element(page.getByRole('option', { name: 'feat/two' })).toBeVisible();
    expect(
      page
        .getByRole('option')
        .elements()
        .map(({ textContent }) => textContent)
    ).toEqual(['New branch The agent names it', 'feat/one Claude, Reviewer', 'feat/two']);
    await page.getByRole('option', { name: /^feat\/one/ }).click();
    expect(chooseBranch).toHaveBeenCalledExactlyOnceWith('feat/one');
  });

  it('is fixed from the start beside another thread', async () => {
    await render(<Screen thread={{ ...plans, branch: 'feat/one', workingCopyId: '00000000-0000-4000-8000-0000000000c1' }} />);

    await expect.element(page.getByText('Branch: feat/one')).toBeVisible();
    expect(picker().elements()).toHaveLength(0);
  });

  it('is not there without repositories', async () => {
    const { container } = await render(<Screen />);

    expect(container.textContent).toBe('');
  });

  it('only says the branch the agent is on once something has been said', async () => {
    const open = { entries: [{ role: 'user', content: 'hi' }] } as const;
    await render(<Screen open={open} thread={{ ...plans, branch: 'docs/overview' }} />);

    await expect.element(page.getByText('Branch: docs/overview')).toBeVisible();
    expect(picker().elements()).toHaveLength(0);
  });

  it('comes last in the message box, and leaves the agent its name on a phone', async () => {
    await page.viewport(375, 720);
    const open = { threadId: plans.id, chosenEnvironmentId: shop.id, chosenBranch: 'claude/registry-sample-app-v2' };
    await render(
      <StubContexts threads={{ threads: [plans] }} open={open} environments={{ environments: [defaultEnvironment, shop] }}>
        <MessageComposer />
      </StubContexts>
    );

    const labels = page
      .getByRole('combobox')
      .elements()
      .map((element) => element.getAttribute('aria-label'));
    expect(labels).toEqual(['Agent', 'Environment', 'Branch']);
    const name = page.getByRole('combobox', { name: 'Agent' }).getByText('Claude').element();
    expect(name.clientWidth).toBeGreaterThan(0);
    expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
  });
});
