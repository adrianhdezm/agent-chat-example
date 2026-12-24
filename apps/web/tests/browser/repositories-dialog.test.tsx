import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page, userEvent } from 'vitest/browser';

import { ThreadSidebar } from '~/components/thread-sidebar';
import { SidebarProvider } from '~/components/ui/sidebar';
import { Toaster } from '~/components/ui/toast';
import { failed, succeeded } from '~/lib/action-result';

import { pickForRow } from '../utils/row-menu';
import { projectOf, repositoryOf, stubApi } from '../utils/stub-api';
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

/** The dialog that connects one, opened from there. */
async function openConnect(stub: Partial<ProjectListStub> = {}) {
  const list = await open(stub);
  await list.getByRole('button', { name: 'Connect a repository' }).click();
  return page.getByRole('dialog', { name: 'Connect a repository' });
}

/** Clicks beside every dialog. */
async function clickBeside() {
  await userEvent.click(document.documentElement, { position: { x: 3, y: 3 }, force: true });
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

  it('connects one from GitHub, cloned into the folder that is chosen, and goes back to the list', async () => {
    const connectRepository = vi.fn(() => Promise.resolve(succeeded()));
    const dialog = await openConnect({ connectRepository });

    await dialog.getByRole('textbox', { name: 'Repository' }).fill('https://github.com/acme/shared');
    await dialog.getByRole('textbox', { name: 'Clone into' }).fill('~/code');
    await userEvent.keyboard('{Enter}');

    await expect.element(dialog).not.toBeInTheDocument();
    await expect.element(page.getByRole('dialog', { name: 'Repositories of Webshop' })).toBeVisible();
    expect(connectRepository.mock.calls).toEqual([[webshop.id, { from: 'github', name: 'acme/shared', parentFolder: '~/code' }]]);
  });

  it('says why a local folder cannot be connected, and keeps what was typed', async () => {
    const connectRepository = vi.fn(() => Promise.resolve(failed('not a git repository')));
    const dialog = await openConnect({ connectRepository });

    await dialog.getByRole('radio', { name: 'Local folder' }).click();
    await dialog.getByRole('textbox', { name: 'Folder' }).fill('~/notes');
    await dialog.getByRole('button', { name: 'Connect', exact: true }).click();

    await expect.element(dialog.getByRole('alert')).toHaveTextContent('not a git repository');
    await expect.element(dialog.getByRole('textbox', { name: 'Folder' })).toHaveValue('~/notes');
    expect(connectRepository.mock.calls).toEqual([[webshop.id, { from: 'folder', folder: '~/notes' }]]);
  });

  it('says in a toast why one could not be connected when it is closed before that is known', async () => {
    const { promise, resolve } = Promise.withResolvers<ReturnType<typeof failed>>();
    const dialog = await openConnect({ connectRepository: () => promise });
    await dialog.getByRole('textbox', { name: 'Repository' }).fill('acme/shared');
    await userEvent.keyboard('{Enter}');

    await userEvent.keyboard('{Escape}');
    await expect.element(dialog).not.toBeInTheDocument();
    resolve(failed('GitHub has no acme/shared'));

    await expect.element(page.getByText('GitHub has no acme/shared').first()).toBeVisible();
  });

  it('keeps what was typed when there is a click beside it, and closes the list with one', async () => {
    const dialog = await openConnect();
    await dialog.getByRole('textbox', { name: 'Repository' }).fill('acme/shared');

    await clickBeside();
    await expect.element(dialog.getByRole('textbox', { name: 'Repository' })).toHaveValue('acme/shared');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    const list = page.getByRole('dialog', { name: 'Repositories of Webshop' });
    await expect.element(list).toBeVisible();

    await clickBeside();
    await expect.element(list).not.toBeInTheDocument();
  });

  it('has a folder chosen by going through them, from the one that is typed', async () => {
    // Arrange
    const requests = stubApi();
    const answer = async (index: number, body: unknown, status = 200) => {
      await vi.waitFor(() => {
        expect(requests).toHaveLength(index + 1);
      });
      requests[index]?.answer(body, status);
    };
    const dialog = await openConnect();
    await dialog.getByRole('radio', { name: 'Local folder' }).click();
    await dialog.getByRole('textbox', { name: 'Folder' }).fill('~/gone');

    // Act
    await dialog.getByRole('button', { name: 'Browse for Folder' }).click();
    const chooser = page.getByRole('dialog', { name: 'Choose a folder' });
    await answer(0, { status: 'error', message: 'There is no folder /home/me/gone' }, 409);
    await expect.element(chooser.getByRole('alert')).toHaveTextContent('There is no folder /home/me/gone');
    await chooser.getByRole('button', { name: 'Home folder' }).click();
    await answer(1, { folder: '/home/me', parent: '/home', folders: [{ name: 'api', folder: '/home/me/api', isRepository: true }] });
    await expect.element(chooser.getByRole('alert')).not.toBeInTheDocument();
    await chooser.getByRole('button', { name: 'api Git' }).click();
    await answer(2, { folder: '/home/me/api', parent: '/home/me', folders: [] });
    await expect.element(chooser.getByText('No folders in here')).toBeVisible();
    await chooser.getByRole('button', { name: 'Choose this folder' }).click();

    // Assert
    await expect.element(chooser).not.toBeInTheDocument();
    await expect.element(dialog.getByRole('textbox', { name: 'Folder' })).toHaveValue('/home/me/api');
    expect(requests.map(({ request }) => request)).toEqual([
      'GET /api/folders?folder=%7E%2Fgone',
      'GET /api/folders?folder=%7E',
      'GET /api/folders?folder=%2Fhome%2Fme%2Fapi'
    ]);
  });

  it('changes the setup command of one', async () => {
    const updateRepository = vi.fn(() => Promise.resolve(succeeded()));
    const list = await open({
      projects: [{ ...webshop, repositories: [{ ...api, setupCommand: 'pnpm install' }, web] }],
      updateRepository
    });
    await expect.element(list.getByRole('button', { name: 'Add a setup command to web' })).toBeVisible();

    await list.getByRole('button', { name: 'Change the setup command of api, pnpm install' }).click();
    const dialog = page.getByRole('dialog', { name: 'Setup command of api' });
    await expect.element(dialog.getByRole('textbox', { name: 'Command' })).toHaveValue('pnpm install');
    await dialog.getByRole('textbox', { name: 'Command' }).fill('make');
    await userEvent.keyboard('{Enter}');

    await expect.element(dialog).not.toBeInTheDocument();
    expect(updateRepository.mock.calls).toEqual([[webshop.id, api.id, { setupCommand: 'make' }]]);
  });

  it('leaves the focus on the menu it was opened from', async () => {
    const dialog = await open();

    await userEvent.keyboard('{Escape}');

    await expect.element(dialog).not.toBeInTheDocument();
    await expect.element(page.getByRole('button', { name: 'Actions for Webshop' })).toHaveFocus();
  });
});
