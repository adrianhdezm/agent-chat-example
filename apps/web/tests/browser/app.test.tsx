import { afterEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';

import { routes } from '~/routes';

import { renderRoutes } from '../utils/render-routes';
import { stubApi, threadOf } from '../utils/stub-api';

const confirmDelete = () => page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();

describe('app', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens on the welcome screen, with no server to answer', async () => {
    await renderRoutes(routes);

    await expect.element(page.getByRole('heading', { name: 'Welcome to Simple Threads' })).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'New Thread' })).toBeVisible();
  });

  it('goes to the welcome screen from a page it does not have', async () => {
    window.history.replaceState(null, '', '#/settings');

    await renderRoutes(routes);

    await expect.element(page.getByRole('heading', { name: 'Welcome to Simple Threads' })).toBeVisible();
    expect(window.location.hash).toBe('#/');
  });

  it('opens the threads again with Back and Forward, but not one that was deleted', async () => {
    // Arrange
    const requests = stubApi();
    await renderRoutes(routes);
    const heading = (name: string) => expect.element(page.getByRole('heading', { name })).toBeVisible();
    for (const [index, title] of ['Plans', 'Notes', 'Ideas'].entries()) {
      await page.getByRole('button', { name: 'New Thread', exact: true }).click();
      requests[index]?.answer(threadOf(index, title));
      await heading(title);
    }

    // Act and assert
    window.history.back();
    await heading('Notes');
    window.history.forward();
    await heading('Ideas');
    await page.getByRole('button', { name: 'Delete Ideas' }).click();
    await confirmDelete();
    requests[3]?.answer();
    await heading('Welcome to Simple Threads');
    window.history.back();
    await heading('Notes');
  });

  it('goes from a thread to the agents and back', async () => {
    const requests = stubApi();
    await renderRoutes(routes);
    await page.getByRole('button', { name: 'New Thread', exact: true }).click();
    requests[0]?.answer(threadOf(1, 'Plans'));
    await expect.element(page.getByRole('heading', { name: 'Plans' })).toBeVisible();

    const link = page.getByRole('link', { name: 'Agents' });
    await link.click();
    await expect.element(page.getByRole('heading', { name: 'Agents' })).toBeVisible();
    await expect.element(link).toHaveAttribute('aria-current', 'page');
    window.history.back();

    await expect.element(page.getByRole('heading', { name: 'Plans' })).toBeVisible();
  });

  it('leaves the thread opened while another was being deleted', async () => {
    // Arrange
    const requests = stubApi();
    await renderRoutes(routes);
    for (const [index, title] of ['Plans', 'Notes'].entries()) {
      await page.getByRole('button', { name: 'New Thread', exact: true }).click();
      requests[index]?.answer(threadOf(index, title));
      await expect.element(page.getByRole('heading', { name: title })).toBeVisible();
    }

    // Act
    await page.getByRole('button', { name: 'Delete Notes' }).click();
    await confirmDelete();
    await page.getByRole('button', { name: 'Plans', exact: true }).click();
    requests[2]?.answer();
    await expect.element(page.getByRole('button', { name: 'Notes', exact: true })).not.toBeInTheDocument();

    // Assert
    // Long enough for the late answer to have closed it.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(page.getByRole('heading', { name: 'Plans' }).elements()).toHaveLength(1);
  });
});
