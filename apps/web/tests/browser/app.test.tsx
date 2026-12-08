import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { App } from '~/app';

describe('app', () => {
  it('opens on the welcome screen, with no server to answer', async () => {
    await render(<App />);

    await expect.element(page.getByRole('heading', { name: 'Welcome to Simple Conversations' })).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'New Conversation' })).toBeVisible();
  });
});
