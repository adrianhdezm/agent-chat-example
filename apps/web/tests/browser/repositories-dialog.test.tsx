import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page, userEvent } from 'vitest/browser';

import { ThreadSidebar } from '~/components/thread-sidebar';
import { SidebarProvider } from '~/components/ui/sidebar';
import { Toaster } from '~/components/ui/toast';
import { failed, succeeded } from '~/lib/action-result';

import { pickForRow } from '../utils/row-menu';
import { projectOf, repositoryOf } from '../utils/stub-api';
import { type ProjectListStub, StubContexts } from '../utils/stub-contexts';

const api = repositoryOf(1, 'api', { canPush: false });
const web = repositoryOf(2, 'web', { status: 'failed', branch: null, error: 'There is already something in it' });
const webshop = { ...projectOf(1, 'Webshop'), repositories: [api, web] };

/** The sidebar with the dialog of the project's repositories open. */
async function open(stub: Partial<ProjectListStub> = {}) {
  await render(
    <StubContexts projects={{ projects: [webshop], ...stub }}>
      <SidebarProvider>
        <ThreadSidebar />
      </SidebarProvider>
      <Toaster />
    </StubContexts>
  );
  await pickForRow('Webshop', 'Repositories');
  return page.getByRole('dialog', { name: 'Repositories of Webshop' });
}

describe('repositories-dialog', () => {
  it('shows each repository, where it is and how, and retries or disconnects one', async () => {
    // Arrange
    const retryRepository = vi.fn(() => Promise.resolve(succeeded()));
    const disconnectRepository = vi.fn(() => Promise.resolve(succeeded()));
    const dialog = await open({ retryRepository, disconnectRepository });
    const item = (name: string) => dialog.getByRole('listitem').filter({ hasText: name });

    // Act
    await item('acme/web').getByRole('button', { name: 'Retry' }).click();
    await dialog.getByRole('button', { name: 'Disconnect api' }).click();

    // Assert
    for (const text of ['main', 'Read only', '/home/me/code/api']) {
      await expect.element(item('acme/api').getByText(text, { exact: true })).toBeVisible();
    }
    await expect.element(item('acme/web').getByText('There is already something in it')).toBeVisible();
    expect(item('acme/api').getByRole('button', { name: 'Retry' }).query()).toBeNull();
    expect(retryRepository.mock.calls).toEqual([[webshop.id, web.id]]);
    expect(disconnectRepository.mock.calls).toEqual([[webshop.id, api.id]]);
  });

  it('connects one from GitHub, cloned into the folder that is chosen, and is empty for the next', async () => {
    const connectRepository = vi.fn(() => Promise.resolve(succeeded()));
    const dialog = await open({ connectRepository });

    await dialog.getByRole('textbox', { name: 'Repository' }).fill('https://github.com/acme/shared');
    await dialog.getByRole('textbox', { name: 'Clone into' }).fill('~/code');
    await userEvent.keyboard('{Enter}');

    await expect.element(dialog.getByRole('textbox', { name: 'Repository' })).toHaveValue('');
    expect(connectRepository.mock.calls).toEqual([[webshop.id, { from: 'github', name: 'acme/shared', parentFolder: '~/code' }]]);
  });

  it('says why a local folder cannot be connected, and keeps what was typed', async () => {
    const connectRepository = vi.fn(() => Promise.resolve(failed('not a git repository')));
    const dialog = await open({ connectRepository });

    await dialog.getByRole('radio', { name: 'Local folder' }).click();
    await dialog.getByRole('textbox', { name: 'Folder' }).fill('~/notes');
    await dialog.getByRole('button', { name: 'Connect', exact: true }).click();

    await expect.element(dialog.getByRole('alert')).toHaveTextContent('not a git repository');
    await expect.element(dialog.getByRole('textbox', { name: 'Folder' })).toHaveValue('~/notes');
    expect(connectRepository.mock.calls).toEqual([[webshop.id, { from: 'folder', folder: '~/notes' }]]);
  });

  it('says in a toast why one could not be connected when it is closed before that is known', async () => {
    const { promise, resolve } = Promise.withResolvers<ReturnType<typeof failed>>();
    const dialog = await open({ connectRepository: () => promise });
    await dialog.getByRole('textbox', { name: 'Repository' }).fill('acme/shared');
    await userEvent.keyboard('{Enter}');

    await userEvent.keyboard('{Escape}');
    await expect.element(dialog).not.toBeInTheDocument();
    resolve(failed('GitHub has no acme/shared'));

    await expect.element(page.getByText('GitHub has no acme/shared').first()).toBeVisible();
  });

  it('leaves the focus on the menu it was opened from', async () => {
    const dialog = await open();

    await userEvent.keyboard('{Escape}');

    await expect.element(dialog).not.toBeInTheDocument();
    await expect.element(page.getByRole('button', { name: 'Actions for Webshop' })).toHaveFocus();
  });
});
