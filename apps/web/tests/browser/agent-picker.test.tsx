import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { AgentPicker } from '~/components/agent-picker';
import type { AgentListContextValue } from '~/contexts/agent-list-context';
import type { OpenThreadContextValue } from '~/contexts/open-thread-context';

import { renderRoutes } from '../utils/render-routes';
import { agentOf, bothHarnesses, claude, codex, threadOf } from '../utils/stub-api';
import { StubContexts } from '../utils/stub-contexts';

const thread = threadOf(1, 'Plans');
const reviewer = agentOf(3, 'Reviewer', 'codex');

function Screen({ open, agents }: { readonly open?: Partial<OpenThreadContextValue>; readonly agents?: Partial<AgentListContextValue> }) {
  return (
    <StubContexts
      threads={{ threads: [thread] }}
      open={{ threadId: thread.id, ...open }}
      agents={{ agents: [claude, codex, reviewer], ...agents }}
    >
      <AgentPicker />
    </StubContexts>
  );
}

/** The agent the picker shows, without its arrow, which the browser counts as text. */
const shown = () => picker().element().textContent.replace('▼', '');

const picker = () => page.getByRole('combobox', { name: 'Agent' });

describe('agent-picker', () => {
  it('shows the thread’s agent, and picks another before the first message', async () => {
    const chooseAgent = vi.fn();
    await render(<Screen open={{ chooseAgent }} />);
    await expect.poll(shown).toBe('Claude');

    await picker().click();
    await page.getByRole('option', { name: 'Reviewer' }).click();

    expect(chooseAgent).toHaveBeenCalledExactlyOnceWith(reviewer.id);
  });

  it('shows the agent that was picked', async () => {
    await render(<Screen open={{ chosenAgentId: reviewer.id }} />);

    await expect.poll(shown).toBe('Reviewer');
  });

  it('only says the agent once something has been said', async () => {
    await render(<Screen open={{ entries: [{ role: 'user', content: 'hi' }] }} />);

    await expect.element(page.getByText('Agent: Claude')).toBeVisible();
    expect(picker().elements()).toHaveLength(0);
  });

  it('shows the agents of a harness the server has no credentials for, which cannot be picked', async () => {
    const harnesses = { ...bothHarnesses, harnesses: [{ id: 'claude' as const, isAvailable: true }] };
    await render(<Screen agents={{ harnesses }} />);

    await picker().click();

    for (const name of ['Codex Not set up', 'Reviewer Not set up']) {
      await expect.element(page.getByRole('option', { name })).toHaveAttribute('aria-disabled', 'true');
    }
  });

  it('has room for the names of agents that cannot be picked, which may differ only at their end', async () => {
    const helper = agentOf(4, 'Helper number 12', 'codex');
    const harnesses = { ...bothHarnesses, harnesses: [{ id: 'claude' as const, isAvailable: true }] };
    await render(<Screen agents={{ agents: [claude, helper], harnesses }} />);

    await picker().click();

    const name = page.getByText('Helper number 12').element();
    expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
  });

  it('leads to the agents’ page, which picks none', async () => {
    const chooseAgent = vi.fn();
    await renderRoutes([{ path: '*', element: <Screen open={{ chooseAgent }} /> }]);

    await picker().click();
    await page.getByRole('option', { name: 'Manage agents…' }).click();

    await expect.poll(() => window.location.hash).toBe('#/agents');
    expect(chooseAgent).not.toHaveBeenCalled();
  });
});
