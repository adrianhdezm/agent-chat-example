import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { useAgentList, useAgentListActions } from '~/state/agent-list/agent-list.context';
import { AgentListProvider } from '~/state/agent-list/agent-list.provider';
import { statusOf } from '~/state/agent-list/agent-list.selectors';

import { agentOf, bothHarnesses, claude, harnessesWith, stubApi } from '../utils/stub-api';
import { OfflineConnection } from '../utils/stub-contexts';

const writer = agentOf(3, 'Writer');
const input = {
  name: 'Writer',
  harness: 'claude',
  model: null,
  effort: null,
  instructions: '',
  skillIds: [] as string[],
  mcpServerIds: [] as string[]
} as const;
const onSaved = vi.fn();

function Screen() {
  const { agents, harnesses } = useAgentList();
  const { refresh, save, change, changeHarness, checkHarnesses } = useAgentListActions();
  return (
    <>
      <button onClick={() => void refresh()}>Refresh</button>
      <button onClick={() => void save(input).then(onSaved)}>Save</button>
      <button onClick={() => void change(writer.id, { skillIds: [], mcpServerIds: [] }).then(onSaved)}>Change</button>
      <button onClick={() => void changeHarness('codex', { isDefault: true })}>Default</button>
      <button onClick={() => void checkHarnesses()}>Check</button>
      <p>Codex: {statusOf('codex', harnesses)}</p>
      <p>New threads: {harnesses?.defaultHarness}</p>
      <output>{agents.map(({ name }) => name).join(', ')}</output>
    </>
  );
}

const Providers = ({ children }: { readonly children: ReactNode }) => (
  <OfflineConnection>
    <AgentListProvider>{children}</AgentListProvider>
  </OfflineConnection>
);

const names = () => page.getByRole('status').element().textContent;
const click = (name: string) => page.getByRole('button', { name }).click();

describe('agent-list-provider', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    onSaved.mockClear();
  });

  it('keeps the latest list when an earlier request is answered last', async () => {
    // Arrange
    const requests = stubApi();
    await render(<Screen />, { wrapper: Providers });
    await click('Refresh');
    await click('Refresh');

    // Act
    requests[2]?.answer([claude, writer]);
    requests[3]?.answer(bothHarnesses);
    await expect.poll(names).toBe('Claude, Writer');
    requests[0]?.answer([claude]);
    requests[1]?.answer(bothHarnesses);
    await new Promise((resolve) => setTimeout(resolve, 50));

    // Assert
    expect(names()).toBe('Claude, Writer');
  });

  it('changes only what it is given of an agent, and shows the agent as the server answers', async () => {
    const requests = stubApi();
    await render(<Screen />, { wrapper: Providers });

    await click('Change');
    requests[0]?.answer({ ...writer, name: 'Editor' });

    await expect.poll(names).toBe('Editor');
    expect(requests[0]?.request).toBe(`PATCH /api/agents/${writer.id}`);
    expect(onSaved).toHaveBeenCalledExactlyOnceWith({ ok: true, value: { ...writer, name: 'Editor' } });
  });

  it('shows the defaults as the server answers once another is picked', async () => {
    const requests = stubApi();
    await render(<Screen />, { wrapper: Providers });

    await click('Default');
    requests[0]?.answer({ ...bothHarnesses, defaultHarness: 'codex' });

    await expect.element(page.getByText('New threads: codex')).toBeVisible();
    expect(requests[0]?.request).toBe('PATCH /api/harnesses/codex');
  });

  it('shows how the logins stand once the server has tried them again', async () => {
    const requests = stubApi();
    await render(<Screen />, { wrapper: Providers });

    await click('Check');
    requests[0]?.answer(harnessesWith('ready', 'refused'));

    await expect.element(page.getByText('Codex: refused')).toBeVisible();
    expect(requests[0]?.request).toBe('POST /api/harnesses/check');
  });

  it.each([
    ['what the server says of a refusal', 409, 'There is already an agent named Writer', 'There is already an agent named Writer'],
    ['its own words for a failure', 500, 'Internal Server Error', 'Could not save the agent']
  ])('answers a save with %s', async (_case, status, message, expected) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const requests = stubApi();
    await render(<Screen />, { wrapper: Providers });

    await click('Save');
    requests[0]?.answer({ status: 'error', message }, status);

    await vi.waitFor(() => {
      expect(onSaved).toHaveBeenCalledExactlyOnceWith({ ok: false, message: expected });
    });
  });
});
