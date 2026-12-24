import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';

import { failed, succeeded } from '~/lib/action-result';
import { McpServersPage } from '~/pages/mcp-servers.page';

import { PageFrame } from '../utils/page-frame';
import { renderRoutes } from '../utils/render-routes';
import { mcpServerOf } from '../utils/stub-api';
import type { McpServerListStub } from '../utils/stub-contexts';
import { StubContexts } from '../utils/stub-contexts';

const github = { ...mcpServerOf(1, 'github'), hasToken: true };
const tracker = mcpServerOf(2, 'tracker');

const show = (mcpServers: Partial<McpServerListStub> = {}) =>
  renderRoutes([
    {
      path: '*',
      element: (
        <StubContexts mcpServers={{ servers: [github, tracker], ...mcpServers }}>
          <PageFrame>
            <McpServersPage />
          </PageFrame>
        </StubContexts>
      )
    }
  ]);

const button = (name: string) => page.getByRole('button', { name, exact: true });
const field = (name: string) => page.getByLabelText(name, { exact: true });
const card = (name: string) => page.getByRole('listitem').filter({ has: page.getByRole('link', { name, exact: true }) });

describe('mcp-servers-page', () => {
  it('shows each server on a card that says whether it has a token and leads to its page', async () => {
    await show();

    await expect.element(card('github')).toHaveTextContent('githubToken savedhttps://github.example.com/mcp');
    await expect.element(card('tracker')).toHaveTextContent('trackerhttps://tracker.example.com/mcp');
    await card('github').getByText(github.url).click({ force: true });

    await expect.poll(() => window.location.hash).toBe(`#/mcp-servers/${github.id}`);
  });

  it('says that there are none yet, once the server said so', async () => {
    await show({ servers: [] });

    await expect.element(page.getByText('No MCP servers yet')).toBeVisible();
  });

  it('says nothing of how many there are while they load', async () => {
    await show({ servers: [], status: 'loading' });

    await expect.element(page.getByRole('status')).toHaveTextContent('Loading MCP servers');
    expect(page.getByText('No MCP servers yet').elements()).toHaveLength(0);
  });

  it('says why they could not be loaded', async () => {
    await show({ servers: [], status: 'failed', error: 'Could not load the MCP servers' });

    await expect.element(page.getByRole('alert')).toMatchTextContent(/^Could not load the MCP servers/);
    expect(page.getByText('No MCP servers yet').elements()).toHaveLength(0);
  });

  it.each([
    ['with the token that was pasted, which is not shown', ' abc ', 'abc'],
    ['without a token', '', null]
  ])('adds a server %s, in a dialog that closes once it is saved', async (_case, typed, token) => {
    // Arrange
    const create = vi.fn(() => Promise.resolve(succeeded(github)));
    await show({ create });

    // Act
    await button('New MCP server').click();
    await expect.element(field('Name')).toHaveFocus();
    await field('Name').fill('search');
    await field('Address').fill('https://search.example.com/mcp');
    await expect.element(field('Token')).toHaveAttribute('type', 'password');
    await field('Token').fill(typed);
    await button('Create').click();

    // Assert
    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
    expect(create).toHaveBeenCalledExactlyOnceWith({ name: 'search', url: 'https://search.example.com/mcp', token });
  });

  it('stays in the dialog with why when the address is not encrypted, without asking the server', async () => {
    const create = vi.fn(() => Promise.resolve(succeeded(github)));
    await show({ create });

    await button('New MCP server').click();
    await field('Name').fill('search');
    await field('Address').fill('http://search.example.com/mcp');
    await button('Create').click();

    await expect.element(page.getByRole('alert')).toMatchTextContent(/^Give the whole address/);
    expect(create).not.toHaveBeenCalled();
  });

  it('stays in the dialog with why when the server refuses', async () => {
    await show({ create: () => Promise.resolve(failed('There is already an MCP server named github')) });

    await button('New MCP server').click();
    await field('Name').fill('github');
    await field('Address').fill(github.url);
    await button('Create').click();

    await expect.element(page.getByRole('alert')).toHaveTextContent('There is already an MCP server named github');
    await expect.element(field('Name')).toHaveValue('github');
  });
});
