import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page, userEvent } from 'vitest/browser';

import type { Thread } from '@cortex/protocol';

import { ThreadSidebar } from '~/components/thread-sidebar';
import { SidebarProvider, SidebarTrigger } from '~/components/ui/sidebar';

import { claude, stubApi } from '../utils/stub-api';
import { StubContexts } from '../utils/stub-contexts';

const thread = (id: string, title: string): Thread => ({
  id,
  title,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  usage: { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 },
  agent: { id: claude.id, name: 'Claude', harness: 'claude' },
  environment: null,
  branch: null,
  workingCopyId: null,
  status: 'waiting'
});
const modifier = navigator.userAgent.includes('Mac') ? 'Meta' : 'Control';
const threads = [thread('a', 'Plans'), thread('b', 'Notes')];

describe('thread-sidebar', () => {
  it('opens the thread it creates', async () => {
    const open = vi.fn();
    await render(
      <StubContexts threads={{ create: () => Promise.resolve(thread('c', 'New Thread')) }} open={{ open }}>
        <SidebarProvider>
          <ThreadSidebar />
        </SidebarProvider>
      </StubContexts>
    );

    await page.getByRole('button', { name: 'New Thread' }).click();

    await expect.poll(() => open.mock.calls).toEqual([['c']]);
  });

  it.each([
    ['loading', 'Loading threads'],
    ['ready', 'No threads yet']
  ] as const)('tells what a list without threads means when it is %s', async (status, text) => {
    await render(
      <StubContexts threads={{ status }}>
        <SidebarProvider>
          <ThreadSidebar />
        </SidebarProvider>
      </StubContexts>
    );

    await expect.element(page.getByText(text)).toBeInTheDocument();
  });

  it('creates a thread from the keyboard', async () => {
    const create = vi.fn(() => Promise.resolve(undefined));
    await render(
      <StubContexts threads={{ create }}>
        <SidebarProvider>
          <ThreadSidebar />
        </SidebarProvider>
      </StubContexts>
    );

    await userEvent.keyboard(`{${modifier}>}{Shift>}O{/Shift}{/${modifier}}`);

    expect(create).toHaveBeenCalledOnce();
  });

  it('opens the sidebar on its search from the keyboard', async () => {
    // Arrange
    await render(
      <StubContexts>
        <SidebarProvider defaultOpen={false}>
          <ThreadSidebar />
        </SidebarProvider>
      </StubContexts>
    );
    const search = page.getByRole('searchbox', { name: 'Search threads' });
    await expect.element(search).not.toBeInViewport();

    // Act
    await userEvent.keyboard(`{${modifier}>}k{/${modifier}}`);

    // Assert
    await expect.element(search).toHaveFocus();
    await expect.element(search).toBeInViewport({ ratio: 1 });
  });

  it('shows the threads the search finds, and all of them again after a new one', async () => {
    // Arrange
    await render(
      <StubContexts threads={{ threads, create: () => Promise.resolve(thread('c', 'New Thread')) }}>
        <SidebarProvider>
          <ThreadSidebar />
        </SidebarProvider>
      </StubContexts>
    );
    const search = page.getByRole('searchbox', { name: 'Search threads' });
    const plans = page.getByRole('button', { name: 'Plans', exact: true });

    // Act
    await search.fill('note');

    // Assert
    await expect.element(page.getByRole('button', { name: 'Notes', exact: true })).toBeVisible();
    expect(plans.query()).toBeNull();

    // Act
    await search.fill('nothing like it');

    // Assert
    await expect.element(page.getByText('No threads found')).toBeVisible();

    // Act
    await page.getByRole('button', { name: 'New Thread' }).click();

    // Assert
    await expect.element(search).toHaveValue('');
    await expect.element(plans).toBeVisible();
  });

  it('tells the threads that work, have finished unseen and wait for the user apart, while it is connected', async () => {
    // Arrange
    const show = (isConnected: boolean) => (
      <StubContexts
        threads={{
          threads: [{ ...thread('a', 'Plans'), status: 'working' }, { ...thread('c', 'Trip'), status: 'finished' }, thread('b', 'Notes')]
        }}
        open={{ isConnected }}
      >
        <SidebarProvider>
          <ThreadSidebar />
        </SidebarProvider>
      </StubContexts>
    );
    const statuses = () => [...document.querySelectorAll('nav [data-status]')].map((dot) => dot.getAttribute('data-status'));

    // Act
    const screen = await render(show(true));

    // Assert
    await expect.element(page.getByRole('button', { name: 'Plans', exact: true })).toHaveAccessibleDescription('The agent is working');
    await expect.element(page.getByRole('button', { name: 'Notes', exact: true })).toHaveAccessibleDescription('Waiting for you');
    await expect
      .element(page.getByRole('button', { name: 'Trip', exact: true }))
      .toHaveAccessibleDescription('Finished since you last looked');
    expect(statuses()).toEqual(['working', 'finished', 'waiting']);

    // Act
    await screen.rerender(show(false));

    // Assert
    expect(statuses()).toEqual([]);
  });

  it.each([
    ['lets go of a thread once it is deleted', true, [['a']]],
    ['holds on to a thread when deleting it fails', false, []]
  ])('%s', async (_case, isDeleted, closed) => {
    // Arrange
    const close = vi.fn();
    const remove = vi.fn(() => Promise.resolve(isDeleted));
    await render(
      <StubContexts threads={{ threads, remove }} open={{ close, threadId: 'a' }}>
        <SidebarProvider>
          <ThreadSidebar />
        </SidebarProvider>
      </StubContexts>
    );

    // Act
    await page.getByRole('button', { name: 'Delete Plans' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Delete this thread?' });
    await expect.element(dialog).toHaveAccessibleDescription(/Plans/);
    expect(remove).not.toHaveBeenCalled();
    await dialog.getByRole('button', { name: 'Delete' }).click();

    // Assert
    await expect.element(dialog).not.toBeInTheDocument();
    await expect.poll(() => remove.mock.calls.length).toBe(1);
    await Promise.resolve();
    expect(close.mock.calls).toEqual(closed);
  });

  it.each([
    ['the one after it', 'Plans', 'Notes'],
    ['the one before it when it was the last', 'Notes', 'Plans']
  ])('leaves the focus of a deleted thread on %s', async (_case, deleted, focused) => {
    // Arrange
    const screenOf = (listed: readonly Thread[]) => (
      <StubContexts threads={{ threads: listed, remove }}>
        <SidebarProvider>
          <ThreadSidebar />
        </SidebarProvider>
      </StubContexts>
    );
    const remove = vi.fn(() => Promise.resolve(true));
    const screen = await render(screenOf(threads));

    // Act
    page
      .getByRole('button', { name: `Delete ${deleted}` })
      .element()
      .focus();
    await userEvent.keyboard('{Enter}');
    await expect.element(page.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await userEvent.keyboard('{Tab}{Enter}');
    await expect.poll(() => remove.mock.calls.length).toBe(1);
    await screen.rerender(screenOf(threads.filter(({ title }) => title !== deleted)));

    // Assert
    await expect.element(page.getByRole('alertdialog')).not.toBeInTheDocument();
    await expect.element(page.getByRole('button', { name: focused, exact: true })).toHaveFocus();
  });

  it('warns of work that is nowhere else before a thread is deleted', async () => {
    const requests = stubApi();
    await render(
      <StubContexts threads={{ threads }}>
        <SidebarProvider>
          <ThreadSidebar />
        </SidebarProvider>
      </StubContexts>
    );

    await page.getByRole('button', { name: 'Delete Plans' }).click();
    expect(requests[0]?.request).toBe('GET /api/threads/a/unsaved-work');
    requests[0]?.answer({ changedFiles: 1, unpushedCommits: 0 });

    await expect.element(page.getByText('Its files go too, with 1 changed file that is not committed.')).toBeVisible();
    vi.restoreAllMocks();
  });

  it('says that its files stay when another agent works in them', async () => {
    stubApi();
    const workingCopyId = '00000000-0000-4000-8000-0000000000c1';
    const sharing = threads.map((one) => ({ ...one, workingCopyId }));
    await render(
      <StubContexts threads={{ threads: sharing }}>
        <SidebarProvider>
          <ThreadSidebar />
        </SidebarProvider>
      </StubContexts>
    );

    await page.getByRole('button', { name: 'Delete Plans' }).click();

    await expect.element(page.getByText(/Its files stay, as Claude works in them too\./)).toBeVisible();
    vi.restoreAllMocks();
  });

  it('asks whether to delete a thread titled with one long word within its dialog', async () => {
    await render(
      <StubContexts threads={{ threads: [thread('a', `https://example.com/${'W'.repeat(40)}`)] }}>
        <SidebarProvider>
          <ThreadSidebar />
        </SidebarProvider>
      </StubContexts>
    );

    await page.getByRole('button', { name: /^Delete https/ }).click();

    const dialog = page.getByRole('alertdialog').element();
    expect(dialog.scrollWidth).toBe(dialog.clientWidth);
  });

  describe('on a phone', () => {
    beforeEach(() => page.viewport(390, 800));
    afterEach(() => page.viewport(1280, 720));

    it('opens on its search from the keyboard', async () => {
      await render(
        <StubContexts>
          <SidebarProvider>
            <ThreadSidebar />
          </SidebarProvider>
        </StubContexts>
      );

      await userEvent.keyboard(`{${modifier}>}k{/${modifier}}`);

      await expect.element(page.getByRole('searchbox', { name: 'Search threads' })).toHaveFocus();
    });

    it('gets out of the way once a thread is opened', async () => {
      // Arrange
      const open = vi.fn();
      await render(
        <StubContexts threads={{ threads }} open={{ open }}>
          <SidebarProvider>
            <ThreadSidebar />
            <SidebarTrigger />
          </SidebarProvider>
        </StubContexts>
      );
      await page.getByRole('button', { name: 'Toggle Sidebar' }).click();

      // Act
      await page.getByRole('button', { name: 'Notes', exact: true }).click();

      // Assert
      expect(open).toHaveBeenCalledExactlyOnceWith('b');
      await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
    });
  });
});
