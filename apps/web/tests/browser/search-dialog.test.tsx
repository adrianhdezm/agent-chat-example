import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';

import { ThreadSidebar } from '~/components/thread-sidebar';
import { SidebarProvider, SidebarTrigger } from '~/components/ui/sidebar';
import { succeeded } from '~/lib/action-result';

import { renderRoutes } from '../utils/render-routes';
import { projectOf, threadOf } from '../utils/stub-api';
import { StubContexts } from '../utils/stub-contexts';

const webshop = projectOf(1, 'Webshop');
const garden = projectOf(2, 'Garden');
const plans = { ...threadOf(1, 'Plans'), projectId: webshop.id, status: 'working' as const };
const prices = { ...threadOf(2, 'Prices'), projectId: webshop.id };
const others = Array.from({ length: 6 }, (_, index) => threadOf(index + 3, `Note ${String(index + 1)}`));

const open = vi.fn();
const create = vi.fn(() => Promise.resolve(succeeded(threadOf(20, 'New Thread'))));
const dialog = page.getByRole('dialog', { name: 'Search' });
const input = dialog.getByRole('combobox');
const options = () =>
  dialog
    .getByRole('option')
    .elements()
    .map((option) => option.textContent);

async function show({ isConnected = true } = {}): Promise<void> {
  window.history.replaceState(null, '', '#/');
  await renderRoutes([
    {
      path: '*',
      element: (
        <StubContexts
          threads={{ threads: [plans, ...others, prices], create }}
          projects={{ status: 'ready', projects: [webshop, garden] }}
          open={{ open, isConnected }}
        >
          <SidebarProvider>
            <ThreadSidebar />
            <SidebarTrigger />
          </SidebarProvider>
        </StubContexts>
      )
    }
  ]);
}

const pressShortcut = () => {
  const modifier = navigator.userAgent.includes('Mac') ? 'Meta' : 'Control';
  return userEvent.keyboard(`{${modifier}>}k{/${modifier}}`);
};

describe('search-dialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('opens from the keyboard on the newest threads and the pages, and closes the same way', async () => {
    await show();

    await pressShortcut();
    await expect.element(input).toHaveFocus();
    expect(options()).toEqual([
      'PlansWebshopThe agent is working',
      ...['1', '2', '3', '4', '5'].map((number) => `Note ${number}Waiting for you`),
      'New thread',
      'Agents',
      'Skills',
      'MCP servers',
      'Settings'
    ]);

    await pressShortcut();
    await expect.element(dialog).not.toBeInTheDocument();
  });

  it('finds threads by the name of their project, and opens the one that is picked with the arrows', async () => {
    await show({ isConnected: false });
    await page.getByRole('button', { name: 'Search' }).click();

    await input.fill('webshop');
    await expect.poll(options).toEqual(['PlansWebshop', 'PricesWebshop', 'New thread in Webshop']);
    await userEvent.keyboard('{ArrowDown}{Enter}');

    expect(open).toHaveBeenCalledExactlyOnceWith(prices.id);
    await expect.element(dialog).not.toBeInTheDocument();
  });

  it('starts a thread in a project', async () => {
    await show();
    await pressShortcut();

    await input.fill('new gar');
    await userEvent.keyboard('{Enter}');

    await expect.poll(() => create.mock.calls).toEqual([[garden.id]]);
  });

  it('goes to a page', async () => {
    await show();
    await pressShortcut();

    await input.fill('settings');
    await userEvent.keyboard('{Enter}');

    await expect.poll(() => window.location.hash).toBe('#/settings');
  });

  it('says when nothing is found, and begins anew the next time', async () => {
    await show();
    await pressShortcut();
    await input.fill('nothing like it');
    await expect.element(dialog.getByText('Nothing found')).toBeVisible();

    await userEvent.keyboard('{Escape}');
    await expect.element(dialog).not.toBeInTheDocument();
    await pressShortcut();

    await expect.element(input).toHaveValue('');
  });

  describe('on a phone', () => {
    beforeEach(() => page.viewport(390, 800));
    afterEach(() => page.viewport(1280, 720));

    it('takes the place of the sidebar it is opened from', async () => {
      await show();
      await page.getByRole('button', { name: 'Toggle Sidebar' }).click();

      await page.getByRole('button', { name: 'Search' }).click();

      await expect.element(input).toHaveFocus();
      await expect.element(page.getByRole('dialog')).toHaveLength(1);
      await expect.element(dialog).toBeInViewport({ ratio: 1 });
    });
  });
});
