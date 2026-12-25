import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { AgentPicker } from '~/components/agent-picker';
import { succeeded } from '~/lib/action-result';

import { renderRoutes } from '../utils/render-routes';
import { agentOf, bothHarnesses, claude, codex, projectOf, threadOf } from '../utils/stub-api';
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

  describe('once something has been said', () => {
    const entries = [{ role: 'user', content: 'hi' }] as const;
    const menu = page.getByRole('button', { name: 'Agent: Claude' });

    it('says that the agent stays, and offers no other for the thread', async () => {
      await render(<Screen open={{ entries }} />);

      await menu.click();

      await expect.element(page.getByText('This thread stays with Claude')).toBeVisible();
      expect(picker().elements()).toHaveLength(0);
    });

    it('starts a new thread with another agent, in the same project', async () => {
      // Arrange
      const inProject = { ...thread, projectId: projectOf(1, 'Webshop').id };
      const started = threadOf(2, 'New Thread');
      const create = vi.fn(() => Promise.resolve(succeeded(started)));
      const open = vi.fn();
      await render(
        <StubContexts
          threads={{ threads: [inProject], create }}
          open={{ threadId: thread.id, entries, open }}
          agents={{ agents: [claude, codex, reviewer] }}
        >
          <AgentPicker />
        </StubContexts>
      );

      // Act
      await menu.click();
      expect(page.getByRole('menuitem', { name: 'Claude' }).elements()).toHaveLength(0);
      await page.getByRole('menuitem', { name: 'Reviewer' }).click();

      // Assert
      await expect.poll(() => open.mock.calls).toEqual([[started.id, reviewer.id]]);
      expect(create).toHaveBeenCalledExactlyOnceWith(inProject.projectId);
    });

    it('does not offer a new thread with an agent the server has no credentials for', async () => {
      const harnesses = { ...bothHarnesses, harnesses: bothHarnesses.harnesses.filter(({ id }) => id === 'claude') };
      await render(<Screen open={{ entries }} agents={{ harnesses }} />);

      await menu.click();

      await expect.element(page.getByRole('menuitem', { name: 'Codex Not set up' })).toHaveAttribute('aria-disabled', 'true');
    });
  });

  it('shows the agents of a harness the server has no credentials for, which cannot be picked', async () => {
    const harnesses = { ...bothHarnesses, harnesses: bothHarnesses.harnesses.filter(({ id }) => id === 'claude') };
    await render(<Screen agents={{ harnesses }} />);

    await picker().click();

    for (const name of ['Codex', 'Reviewer']) {
      await expect.element(page.getByRole('option', { name })).toHaveAttribute('aria-disabled', 'true');
      await expect.element(page.getByRole('option', { name })).toHaveAccessibleDescription('Not set up');
    }
  });

  it('has room for the names of agents that cannot be picked, which may differ only at their end', async () => {
    const helper = agentOf(4, 'Helper number 12', 'codex');
    const harnesses = { ...bothHarnesses, harnesses: bothHarnesses.harnesses.filter(({ id }) => id === 'claude') };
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
