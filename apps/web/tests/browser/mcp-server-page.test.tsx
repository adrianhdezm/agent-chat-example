import { useEffect, useReducer } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';

import type { McpServer } from '@cortex/protocol';

import { succeeded } from '~/lib/action-result';
import { McpServerPage } from '~/pages/mcp-server.page';
import { MCP_SERVER_PATH, pathOfMcpServer } from '~/paths';

import { PageFrame } from '../utils/page-frame';
import { renderRoutes } from '../utils/render-routes';
import { accessTokenOf, mcpServerOf } from '../utils/stub-api';
import type { McpServerListStub } from '../utils/stub-contexts';
import { StubContexts } from '../utils/stub-contexts';

const work = accessTokenOf(1, 'github-work');
const bot = accessTokenOf(2, 'tracker-bot');
const authorization = { name: 'Authorization', text: 'Bearer', tokenId: work.id };
const team = { name: 'X-Team', text: 'design', tokenId: null };
const github: McpServer = { ...mcpServerOf(1, 'github'), headers: [authorization, team] };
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
    <StubContexts mcpServers={{ servers, ...stubs }} accessTokens={{ tokens: [work, bot] }}>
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
  it('shows each header whole, with its token by name, and saves one that changed with the others', async () => {
    // Arrange
    const change = vi.fn(() => Promise.resolve(succeeded(github)));
    await show(github.id, { change });
    await expect.element(field('Name of header 1')).toHaveValue('Authorization');
    await expect.element(field('Text of header 1')).toHaveValue('Bearer');
    await expect.element(field('Token of header 1')).toMatchTextContent(/^github-work/);
    await expect.element(field('Token of header 2')).toMatchTextContent(/^No token/);

    // Act
    await field('Text of header 2').fill('research');
    await button('Save').click();

    // Assert
    await expect.element(page.getByText('Saved', { exact: true })).toBeVisible();
    expect(change).toHaveBeenCalledExactlyOnceWith(github.id, { ...saved, headers: [authorization, { ...team, text: 'research' }] });
  });

  it('adds a header that includes a token there is, and removes another', async () => {
    const change = vi.fn(() => Promise.resolve(succeeded(github)));
    await show(github.id, { change });

    await button('Remove header 1').click();
    await button('Add header').click();
    await expect.element(field('Name of header 2')).toHaveValue('Authorization');
    await field('Token of header 2').click();
    await page.getByRole('option', { name: 'tracker-bot' }).click();
    await button('Save').click();

    expect(change).toHaveBeenCalledExactlyOnceWith(github.id, { ...saved, headers: [team, { ...authorization, tokenId: bot.id }] });
  });

  it('shows a token in the address by its name, and takes one that is typed so', async () => {
    const change = vi.fn(() => Promise.resolve(succeeded(github)));
    await show(github.id, { change });

    await field('Address').fill('https://github.example.com/{tracker-bot}/mcp');
    await expect.element(field('Address')).toHaveValue('https://github.example.com/{tracker-bot}/mcp');
    await expect.element(page.getByRole('alert')).toMatchTextContent(/^Saving sends github-work, tracker-bot to the new address/);
    await button('Save').click();

    expect(change).toHaveBeenCalledExactlyOnceWith(github.id, {
      ...saved,
      url: `https://github.example.com/{${bot.id}}/mcp`,
      headers: github.headers
    });
  });

  it('says which tokens go to another address before that is saved', async () => {
    await show(github.id);
    expect(page.getByText(/to the new address/).elements()).toHaveLength(0);

    await field('Address').fill('https://other.example.com/mcp');

    await expect.element(page.getByRole('alert')).toMatchTextContent(/^Saving sends github-work to the new address/);
    await button('Remove header 1').click();
    expect(page.getByText(/to the new address/).elements()).toHaveLength(0);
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
