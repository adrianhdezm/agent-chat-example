import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { AgentMcpServersField } from '~/components/agent-mcp-servers-field';

import { mcpServerOf } from '../utils/stub-api';
import type { McpServerListStub } from '../utils/stub-contexts';
import { StubContexts } from '../utils/stub-contexts';

const [github, tracker] = [mcpServerOf(1, 'github'), mcpServerOf(2, 'tracker')];

const show = (mcpServerIds: readonly string[], mcpServers: Partial<McpServerListStub>, onEdit = vi.fn()) =>
  render(
    <StubContexts mcpServers={mcpServers}>
      <AgentMcpServersField mcpServerIds={mcpServerIds} onEdit={onEdit} />
    </StubContexts>
  );

describe('agent-mcp-servers-field', () => {
  it.each([
    ['there are none yet', { servers: [] }, /^There are none yet/],
    ['they are still loading', { servers: [], status: 'loading' }, 'Loading the MCP servers…'],
    ['they could not be loaded', { servers: [], status: 'failed' }, 'The MCP servers could not be loaded.']
  ] as const)('says so when %s, and offers none', async (_case, mcpServers, said) => {
    await show([], mcpServers);

    await expect.element(page.getByRole('group', { name: 'MCP servers' }).getByText(said)).toBeVisible();
    expect(page.getByRole('checkbox').elements()).toHaveLength(0);
  });

  it('leaves out a server the agent has that is gone since, once another is picked', async () => {
    const onEdit = vi.fn();
    await show(['00000000-0000-4000-8000-00000000gone', tracker.id], { servers: [github, tracker] }, onEdit);

    await page.getByRole('checkbox', { name: 'github' }).click();

    expect(onEdit).toHaveBeenCalledExactlyOnceWith([github.id, tracker.id]);
  });
});
