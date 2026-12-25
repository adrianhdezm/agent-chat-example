import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page, userEvent } from 'vitest/browser';

import type { Thread } from '@cortex/protocol';

import { ThreadSidebar } from '~/components/thread-sidebar';
import { SidebarProvider, SidebarTrigger } from '~/components/ui/sidebar';
import { type ActionResult, failed, succeeded } from '~/lib/action-result';

import { renderRoutes } from '../utils/render-routes';
import { pickForRow } from '../utils/row-menu';
import { claude, harnessesWith } from '../utils/stub-api';
import { StubContexts } from '../utils/stub-contexts';

const thread = (id: string, title: string): Thread => ({
  id,
  title,
  projectId: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  usage: { inputTokens: 0, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 0 },
  agent: { id: claude.id, name: 'Claude', harness: 'claude' },
  model: 'claude-opus-5-5',
  effort: null,
  skills: [],
  status: 'waiting'
});
const modifier = navigator.userAgent.includes('Mac') ? 'Meta' : 'Control';
const threads = [thread('a', 'Plans'), thread('b', 'Notes')];

describe('thread-sidebar', () => {
  it('opens the thread it creates', async () => {
    const open = vi.fn();
    await render(
      <StubContexts threads={{ create: () => Promise.resolve(succeeded(thread('c', 'New Thread'))) }} open={{ open }}>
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

  it('creates no thread while there is nothing to run it on, and leads to the start, which says so', async () => {
    const create = vi.fn(() => Promise.resolve(failed('Could not create a thread')));
    window.history.replaceState(null, '', '#/agents');
    await renderRoutes([
      {
        path: '*',
        element: (
          <StubContexts threads={{ create }} agents={{ harnesses: harnessesWith('not_set_up', 'refused') }}>
            <SidebarProvider>
              <ThreadSidebar />
            </SidebarProvider>
          </StubContexts>
        )
      }
    ]);

    await page.getByRole('button', { name: 'New Thread' }).click();

    await expect.poll(() => window.location.hash).toBe('#/');
    expect(create).not.toHaveBeenCalled();
  });

  it('creates a thread from the keyboard', async () => {
    const create = vi.fn(() => Promise.resolve(failed('Could not create a thread')));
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
      <StubContexts threads={{ threads, create: () => Promise.resolve(succeeded(thread('c', 'New Thread'))) }}>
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
    const remove = vi.fn(() => Promise.resolve(isDeleted ? succeeded() : failed('Could not delete the thread')));
    await render(
      <StubContexts threads={{ threads, remove }} open={{ close, threadId: 'a' }}>
        <SidebarProvider>
          <ThreadSidebar />
        </SidebarProvider>
      </StubContexts>
    );

    // Act
    await pickForRow('Plans', 'Delete');
    const dialog = page.getByRole('alertdialog', { name: 'Delete this thread?' });
    await expect.element(dialog).toHaveAccessibleDescription(/Plans.*files its agent made/);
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
    const remove = vi.fn(() => Promise.resolve(succeeded()));
    const screen = await render(screenOf(threads));

    // Act
    page
      .getByRole('button', { name: `Actions for ${deleted}` })
      .element()
      .focus();
    await userEvent.keyboard('{Enter}');
    await expect.element(page.getByRole('menuitem', { name: 'Rename' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await expect.element(page.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await userEvent.keyboard('{Tab}{Enter}');
    await expect.poll(() => remove.mock.calls.length).toBe(1);
    await screen.rerender(screenOf(threads.filter(({ title }) => title !== deleted)));

    // Assert
    await expect.element(page.getByRole('alertdialog')).not.toBeInTheDocument();
    await expect.element(page.getByRole('button', { name: focused, exact: true })).toHaveFocus();
  });

  it('leaves the focus on the menu of a thread that is not deleted after all', async () => {
    await render(
      <StubContexts threads={{ threads }}>
        <SidebarProvider>
          <ThreadSidebar />
        </SidebarProvider>
      </StubContexts>
    );

    await pickForRow('Plans', 'Delete');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();

    await expect.element(page.getByRole('button', { name: 'Actions for Plans' })).toHaveFocus();
  });

  it('renames a thread in its row with Enter, and leaves the focus on the row', async () => {
    // Arrange
    const rename = vi.fn(() => Promise.resolve(succeeded()));
    await render(
      <StubContexts threads={{ threads, rename }}>
        <SidebarProvider>
          <ThreadSidebar />
        </SidebarProvider>
      </StubContexts>
    );

    // Act
    await pickForRow('Plans', 'Rename');
    const field = page.getByRole('textbox', { name: 'Rename Plans' });
    await expect.element(field).toHaveFocus();
    await expect.element(field).toHaveValue('Plans');
    // Typed over the title, which is selected.
    await userEvent.keyboard(' Trips {Enter}');

    // Assert
    await expect.element(field).not.toBeInTheDocument();
    expect(rename.mock.calls).toEqual([['a', 'Trips']]);
    await expect.element(page.getByRole('button', { name: 'Plans', exact: true })).toHaveFocus();
  });

  it.each([
    ['with Escape', 'Trips{Escape}', 'Plans'],
    ['when it is not changed', '{Enter}', 'Plans'],
    ['when the field is left with it unchanged', '{ArrowRight}{Tab}', 'Notes'],
    ['when nothing is left of it', '{Backspace}{Enter}', 'Plans']
  ])('leaves the title of a thread as it was %s', async (_case, keys, focused) => {
    // Arrange
    const rename = vi.fn(() => Promise.resolve(succeeded()));
    await render(
      <StubContexts threads={{ threads, rename }}>
        <SidebarProvider>
          <ThreadSidebar />
        </SidebarProvider>
      </StubContexts>
    );

    // Act
    await pickForRow('Plans', 'Rename');
    const field = page.getByRole('textbox', { name: 'Rename Plans' });
    await expect.element(field).toHaveFocus();
    await userEvent.keyboard(keys);

    // Assert
    await expect.element(field).not.toBeInTheDocument();
    expect(rename).not.toHaveBeenCalled();
    await expect.element(page.getByRole('button', { name: focused, exact: true })).toHaveFocus();
  });

  it('renames a thread when its field is left, and leaves the focus where it went', async () => {
    // Arrange
    const rename = vi.fn(() => Promise.resolve(succeeded()));
    await render(
      <StubContexts threads={{ threads, rename }}>
        <SidebarProvider>
          <ThreadSidebar />
        </SidebarProvider>
      </StubContexts>
    );

    // Act
    await pickForRow('Plans', 'Rename');
    const field = page.getByRole('textbox', { name: 'Rename Plans' });
    await expect.element(field).toHaveFocus();
    await userEvent.keyboard('Trips{Tab}');

    // Assert
    await expect.element(field).not.toBeInTheDocument();
    expect(rename.mock.calls).toEqual([['a', 'Trips']]);
    await expect.element(page.getByRole('button', { name: 'Notes', exact: true })).toHaveFocus();
  });

  it('saves a title once when its field is left while Enter still saves it', async () => {
    // Arrange
    const saved = Promise.withResolvers<ActionResult>();
    const rename = vi.fn(() => saved.promise);
    await render(
      <StubContexts threads={{ threads, rename }}>
        <SidebarProvider>
          <ThreadSidebar />
        </SidebarProvider>
      </StubContexts>
    );

    // Act
    await pickForRow('Plans', 'Rename');
    const field = page.getByRole('textbox', { name: 'Rename Plans' });
    await expect.element(field).toHaveFocus();
    await userEvent.keyboard('Trips{Enter}{Enter}{Tab}');
    saved.resolve(succeeded());

    // Assert
    await expect.element(field).not.toBeInTheDocument();
    expect(rename).toHaveBeenCalledOnce();
  });

  it('closes the field on the title a thread had when the new one cannot be saved', async () => {
    const rename = vi.fn(() => Promise.resolve(failed('Could not rename the thread')));
    await render(
      <StubContexts threads={{ threads, rename }}>
        <SidebarProvider>
          <ThreadSidebar />
        </SidebarProvider>
      </StubContexts>
    );

    await pickForRow('Plans', 'Rename');
    await userEvent.keyboard('Trips{Enter}');

    await expect.poll(() => rename.mock.calls).toEqual([['a', 'Trips']]);
    await expect.element(page.getByRole('textbox', { name: 'Rename Plans' })).not.toBeInTheDocument();
    await expect.element(page.getByRole('button', { name: 'Plans', exact: true })).toHaveFocus();
  });

  it('asks whether to delete a thread titled with one long word within its dialog', async () => {
    await render(
      <StubContexts threads={{ threads: [thread('a', `https://example.com/${'W'.repeat(40)}`)] }}>
        <SidebarProvider>
          <ThreadSidebar />
        </SidebarProvider>
      </StubContexts>
    );

    await page.getByRole('button', { name: /^Actions for https/ }).click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();

    const dialog = page.getByRole('alertdialog').element();
    expect(dialog.scrollWidth).toBe(dialog.clientWidth);
  });

  it('says beside the link to the settings whether the server is reachable', async () => {
    const show = (isConnected: boolean) => (
      <StubContexts open={{ isConnected }}>
        <SidebarProvider>
          <ThreadSidebar />
        </SidebarProvider>
      </StubContexts>
    );

    const screen = await render(show(true));
    await expect.element(page.getByRole('status')).toHaveTextContent('Claude: Connected. Codex: Connected.');
    await screen.rerender(show(false));

    await expect.element(page.getByRole('status')).toHaveTextContent('Disconnected');
    await expect.element(page.getByRole('link', { name: 'Settings', exact: true })).toBeVisible();
  });

  it('scrolls a long list of threads between the actions and the settings, which stay in view', async () => {
    // Arrange
    const many = Array.from({ length: 80 }, (_, index) => thread(String(index), `Thread ${String(index)}`));
    await render(
      <StubContexts threads={{ threads: many }}>
        <SidebarProvider>
          <ThreadSidebar />
        </SidebarProvider>
      </StubContexts>
    );
    const last = page.getByRole('button', { name: 'Thread 79', exact: true });
    await expect.element(last).not.toBeInViewport();

    // Act
    last.element().scrollIntoView();

    // Assert
    await expect.element(last).toBeInViewport({ ratio: 1 });
    await expect.element(page.getByRole('button', { name: 'New Thread' })).toBeInViewport({ ratio: 1 });
    await expect.element(page.getByRole('link', { name: 'Settings' })).toBeInViewport({ ratio: 1 });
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

    it('renames a thread in the sidebar that lies over the page', async () => {
      // Arrange
      const rename = vi.fn(() => Promise.resolve(succeeded()));
      await render(
        <StubContexts threads={{ threads, rename }}>
          <SidebarProvider>
            <ThreadSidebar />
            <SidebarTrigger />
          </SidebarProvider>
        </StubContexts>
      );
      await page.getByRole('button', { name: 'Toggle Sidebar' }).click();

      // Act
      await pickForRow('Notes', 'Rename');
      await expect.element(page.getByRole('textbox', { name: 'Rename Notes' })).toHaveFocus();
      await userEvent.keyboard('Ideas{Enter}');

      // Assert
      expect(rename.mock.calls).toEqual([['b', 'Ideas']]);
      await expect.element(page.getByRole('button', { name: 'Notes', exact: true })).toHaveFocus();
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
