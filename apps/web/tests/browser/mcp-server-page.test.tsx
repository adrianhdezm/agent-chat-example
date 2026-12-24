import { useEffect, useReducer } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';

import type { McpServer } from '@cortex/protocol';

import { succeeded } from '~/lib/action-result';
import { McpServerPage } from '~/pages/mcp-server.page';
import { MCP_SERVER_PATH, pathOfMcpServer } from '~/paths';

import { PageFrame } from '../utils/page-frame';
import { renderRoutes } from '../utils/render-routes';
import { mcpServerOf } from '../utils/stub-api';
import type { McpServerListStub } from '../utils/stub-contexts';
import { StubContexts } from '../utils/stub-contexts';

const github: McpServer = { ...mcpServerOf(1, 'github'), hasToken: true };
const tracker = mcpServerOf(2, 'tracker');
const saved = { name: github.name, url: github.url };

/** The MCP servers, as the server tells of them. */
let tell: (servers: readonly McpServer[]) => void;

function Screen(stubs: Partial<McpServerListStub>) {
  const [servers, setServers] = useReducer((_servers: readonly McpServer[], next: readonly McpServer[]) => next, [github, tracker]);
  useEffect(() => {
    tell = setServers;
  }, []);
  return (
    <StubContexts mcpServers={{ servers, ...stubs }}>
      <PageFrame>
        <McpServerPage />
      </PageFrame>
    </StubContexts>
  );
}

const show = (serverId: string, stubs: Partial<McpServerListStub> = {}) => {
  window.history.replaceState(null, '', `#${pathOfMcpServer(serverId)}`);
  return renderRoutes([
    { path: MCP_SERVER_PATH, element: <Screen {...stubs} /> },
    { path: '*', element: <h1>Elsewhere</h1> }
  ]);
};

const button = (name: string) => page.getByRole('button', { name, exact: true });
const field = (name: string) => page.getByLabelText(name, { exact: true });

describe('mcp-server-page', () => {
  it('replaces the token, which is in the form no longer once it is saved', async () => {
    // Arrange
    const change = vi.fn(() => Promise.resolve(succeeded(github)));
    await show(github.id, { change });
    await expect.element(field('New token')).toHaveValue('');
    await expect.element(field('New token')).toHaveAccessibleDescription('A token is saved. Paste another to replace it.');

    // Act
    await field('New token').fill('another');
    await button('Save').click();

    // Assert
    await expect.element(page.getByText('Saved', { exact: true })).toBeVisible();
    await expect.element(field('New token')).toHaveValue('');
    expect(change).toHaveBeenCalledExactlyOnceWith(github.id, { ...saved, token: 'another' });
  });

  it('leaves the token alone when only the name changes', async () => {
    const change = vi.fn(() => Promise.resolve(succeeded(github)));
    await show(github.id, { change });

    await field('Name').fill('code');
    await button('Save').click();

    expect(change).toHaveBeenCalledExactlyOnceWith(github.id, { ...saved, name: 'code' });
  });

  it('deletes the saved token when asked to, and then takes one as for a server that never had any', async () => {
    // Arrange
    const change = vi.fn(() => {
      tell([{ ...github, hasToken: false }, tracker]);
      return Promise.resolve(succeeded(github));
    });
    await show(github.id, { change });

    // Act
    await page.getByRole('checkbox', { name: 'Delete the saved token' }).click();
    await button('Save').click();

    // Assert
    await expect.element(field('Token')).toHaveAccessibleDescription(/^Only if the server asks for one/);
    expect(page.getByRole('checkbox').elements()).toHaveLength(0);
    expect(change).toHaveBeenCalledExactlyOnceWith(github.id, { ...saved, token: null });
  });

  it('says that the token goes with the old address, before another is saved', async () => {
    await show(github.id);

    await field('Address').fill('https://other.example.com/mcp');

    await expect.element(field('New token')).toHaveAccessibleDescription(/^The saved token is only for the old address/);
    expect(page.getByRole('checkbox').elements()).toHaveLength(0);
  });

  it('deletes the server only once that is confirmed', async () => {
    const remove = vi.fn(() => Promise.resolve(succeeded()));
    await show(github.id, { remove });

    await button('Delete MCP server').click();
    const dialog = page.getByRole('alertdialog', { name: 'Delete github?' });
    await expect.element(dialog).toBeVisible();
    expect(remove).not.toHaveBeenCalled();
    await dialog.getByRole('button', { name: 'Delete' }).click();

    expect(remove).toHaveBeenCalledExactlyOnceWith(github.id);
  });

  it('leads back to the servers when its own is gone, also with changes that were not saved', async () => {
    await show(github.id);
    await field('Name').fill('code');

    tell([tracker]);

    await expect.element(page.getByRole('heading', { name: 'Elsewhere' })).toBeVisible();
    expect(window.location.hash).toBe('#/mcp-servers');
  });
});
