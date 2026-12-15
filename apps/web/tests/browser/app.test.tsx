import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { App } from '~/app';

import { stubApi, threadOf } from '../utils/stub-api';

describe('app', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens on the welcome screen, with no server to answer', async () => {
    await render(<App />);

    await expect.element(page.getByRole('heading', { name: 'Welcome to Simple Threads' })).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'New Thread' })).toBeVisible();
  });

  it('leaves the thread opened while another was being deleted', async () => {
    // Arrange
    const requests = stubApi();
    await render(<App />);
    for (const [index, title] of ['Plans', 'Notes'].entries()) {
      await page.getByRole('button', { name: 'New Thread', exact: true }).click();
      requests[index]?.answer(threadOf(index, title));
      await expect.element(page.getByRole('heading', { name: title })).toBeVisible();
    }

    // Act
    await page.getByRole('button', { name: 'Delete Notes' }).click();
    await page.getByRole('button', { name: 'Plans', exact: true }).click();
    requests[2]?.answer();
    await expect.element(page.getByRole('button', { name: 'Notes', exact: true })).not.toBeInTheDocument();

    // Assert
    await expect.element(page.getByRole('heading', { name: 'Plans' })).toBeVisible();
  });
});
