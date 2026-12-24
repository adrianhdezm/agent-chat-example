import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { useMcpServerList, useMcpServerListActions } from '~/state/mcp-server-list/mcp-server-list.context';
import { McpServerListProvider } from '~/state/mcp-server-list/mcp-server-list.provider';

import { mcpServerOf, stubApi } from '../utils/stub-api';
import { OfflineConnection } from '../utils/stub-contexts';

const github = mcpServerOf(1, 'github');
const input = { name: github.name, url: github.url, token: null };
const onDone = vi.fn();

function Screen() {
  const { servers } = useMcpServerList();
  const { create, change, remove } = useMcpServerListActions();
  return (
    <>
      <button onClick={() => void create(input).then(onDone)}>Create</button>
      <button onClick={() => void change(github.id, { token: 'abc' }).then(onDone)}>Change</button>
      <button onClick={() => void remove(github.id).then(onDone)}>Delete</button>
      <output>{servers.map(({ name, hasToken }) => `${name} ${hasToken ? 'with' : 'without'}`).join(', ')}</output>
    </>
  );
}

const Providers = ({ children }: { readonly children: ReactNode }) => (
  <OfflineConnection>
    <McpServerListProvider>{children}</McpServerListProvider>
  </OfflineConnection>
);

const shown = () => page.getByRole('status').element().textContent;
const click = (name: string) => page.getByRole('button', { name }).click();

describe('mcp-server-list-provider', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    onDone.mockClear();
  });

  it('creates a server, changes it and deletes it, and shows what the server answers each time', async () => {
    // Arrange
    const requests = stubApi();
    await render(<Screen />, { wrapper: Providers });

    // Act and assert
    await click('Create');
    requests[0]?.answer(github, 201);
    await expect.poll(shown).toBe('github without');
    await click('Change');
    requests[1]?.answer({ ...github, hasToken: true });
    await expect.poll(shown).toBe('github with');
    await click('Delete');
    requests[2]?.answer();
    await expect.poll(shown).toBe('');
    const path = `/api/mcp-servers/${github.id}`;
    expect(requests.map(({ request }) => request)).toEqual(['POST /api/mcp-servers', `PATCH ${path}`, `DELETE ${path}`]);
  });

  it.each([
    [
      'what the server says of a refusal',
      409,
      'There is already an MCP server named github',
      'There is already an MCP server named github'
    ],
    ['its own words for a failure', 500, 'Internal Server Error', 'Could not save the MCP server']
  ])('answers a save with %s', async (_case, status, message, expected) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const requests = stubApi();
    await render(<Screen />, { wrapper: Providers });

    await click('Create');
    requests[0]?.answer({ status: 'error', message }, status);

    await vi.waitFor(() => {
      expect(onDone).toHaveBeenCalledExactlyOnceWith({ ok: false, message: expected });
    });
  });
});
