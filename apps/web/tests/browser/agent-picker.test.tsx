import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { AgentPicker } from '~/components/agent-picker';

import { renderRoutes } from '../utils/render-routes';
import { agentOf, claude, codex, harnessesWith, threadOf } from '../utils/stub-api';
import type { AgentListStub } from '../utils/stub-contexts';
import type { OpenThreadStub } from '../utils/stub-contexts';
import { StubContexts } from '../utils/stub-contexts';

const thread = threadOf(1, 'Plans');
const reviewer = agentOf(3, 'Reviewer', 'codex');

function Screen({ open, agents }: { readonly open?: Partial<OpenThreadStub>; readonly agents?: Partial<AgentListStub> }) {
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

  it('says what each agent runs on, its own or that of its harness', async () => {
    const own = { ...reviewer, model: 'gpt-6.3-astra', effort: 'xhigh' } as const;
    await render(<Screen agents={{ agents: [claude, own] }} />);

    await picker().click();

    await expect.element(page.getByRole('option', { name: 'Claude' })).toHaveAccessibleDescription('Opus 5.5 · Medium');
    await expect.element(page.getByRole('option', { name: 'Reviewer' })).toHaveAccessibleDescription('GPT-6.3 Astra · Extra high');
  });

  it('shows the thread’s agent disabled once something has been said', async () => {
    await render(<Screen open={{ entries: [{ role: 'user', content: 'hi' }] }} />);

    await expect.element(page.getByRole('button', { name: 'Agent: Claude' })).toBeDisabled();
    expect(picker().elements()).toHaveLength(0);
  });

  it('leaves out the built-in agent of a harness that is not set up, and shows one somebody made, which cannot be picked', async () => {
    const harnesses = harnessesWith('ready', 'not_set_up');
    await render(<Screen agents={{ harnesses }} />);

    await picker().click();

    await expect.element(page.getByRole('option', { name: 'Reviewer' })).toHaveAttribute('aria-disabled', 'true');
    await expect.element(page.getByRole('option', { name: 'Reviewer' })).toHaveAccessibleDescription('Not set up');
    expect(page.getByRole('option', { name: /^Codex/ }).elements()).toHaveLength(0);
  });

  it('shows the agent of a login that is being tried, which can be picked once it works', async () => {
    const screen = await render(<Screen agents={{ harnesses: harnessesWith('ready', 'checking') }} />);
    await picker().click();
    const codexItem = page.getByRole('option', { name: 'Codex', exact: true });
    await expect.element(codexItem).toHaveAttribute('aria-disabled', 'true');
    await expect.element(codexItem).toHaveAccessibleDescription('Checking…');

    await screen.rerender(<Screen />);

    await expect.element(codexItem).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('has room for the names of agents that cannot be picked, which may differ only at their end', async () => {
    const helper = agentOf(4, 'Helper number 12', 'codex');
    const harnesses = harnessesWith('ready', 'not_set_up');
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
