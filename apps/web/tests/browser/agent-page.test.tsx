import { useEffect, useReducer } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';

import type { Agent } from '@cortex/protocol';

import { AgentPage } from '~/components/agent-page';
import { SidebarProvider } from '~/components/ui/sidebar';
import type { AgentListContextValue } from '~/contexts/agent-list-context';
import { AGENT_PATH, pathOfAgent } from '~/lib/agent-route';

import { renderRoutes } from '../utils/render-routes';
import { agentOf, claude, codex } from '../utils/stub-api';
import { StubContexts } from '../utils/stub-contexts';

const writer = { ...agentOf(3, 'Writer', 'codex'), model: 'gpt-x', instructions: 'Write.' };

/** The agents, as the server tells of them. */
let tell: (agents: readonly Agent[]) => void;

function Screen(stubs: Partial<AgentListContextValue>) {
  const [agents, setAgents] = useReducer((_agents: readonly Agent[], next: readonly Agent[]) => next, [claude, codex, writer]);
  useEffect(() => {
    tell = setAgents;
  }, []);
  return (
    <StubContexts agents={{ agents, ...stubs }}>
      <SidebarProvider>
        <AgentPage />
      </SidebarProvider>
    </StubContexts>
  );
}

const show = (agentId: string, stubs: Partial<AgentListContextValue> = {}) => {
  window.history.replaceState(null, '', `#${pathOfAgent(agentId)}`);
  return renderRoutes([
    { path: AGENT_PATH, element: <Screen {...stubs} /> },
    { path: '*', element: <h1>Elsewhere</h1> }
  ]);
};

const button = (name: string) => page.getByRole('button', { name, exact: true });
const field = (name: string) => page.getByRole('textbox', { name });
const agentsLink = page.getByRole('link', { name: 'Agents', exact: true });
const elsewhere = page.getByRole('heading', { name: 'Elsewhere' });

describe('agent-page', () => {
  it('changes an agent from what it is, and says so once it is saved', async () => {
    // Arrange
    const save = vi.fn(() => {
      tell([claude, codex, { ...writer, name: 'Editor' }]);
      return Promise.resolve(undefined);
    });
    await show(writer.id, { save });
    await expect.element(button('Save')).toHaveAttribute('aria-disabled', 'true');

    // Act
    await field('Name').fill('Editor ');
    await button('Save').click();

    // Assert
    await expect.element(page.getByText('Saved', { exact: true })).toBeVisible();
    await expect.element(page.getByRole('heading', { name: 'Editor' })).toBeVisible();
    await expect.element(button('Save')).toHaveAttribute('aria-disabled', 'true');
    expect(save).toHaveBeenCalledExactlyOnceWith(
      { name: 'Editor', harness: 'codex', model: 'gpt-x', instructions: 'Write.', canWrite: true },
      writer.id
    );
  });

  it('makes an agent one that only reads', async () => {
    const save = vi.fn(() => Promise.resolve(undefined));
    await show(writer.id, { save });
    const canWrite = page.getByRole('switch', { name: 'Can change files' });
    await expect.element(canWrite).toBeChecked();

    await canWrite.click();
    await button('Save').click();

    expect(save).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ canWrite: false }), writer.id);
  });

  it('keeps what was typed, with why, when the server refuses', async () => {
    await show(writer.id, { save: () => Promise.resolve('There is already an agent named Claude') });

    await field('Name').fill('Claude');
    await button('Save').click();

    await expect.element(page.getByRole('alert')).toHaveTextContent('There is already an agent named Claude');
    await expect.element(field('Name')).toHaveValue('Claude');
  });

  it('shows a change made elsewhere, apart from what was typed here', async () => {
    await show(writer.id);
    await field('Name').fill('Editor');

    tell([claude, codex, { ...writer, instructions: 'Write well.' }]);

    await expect.element(field('Instructions')).toHaveValue('Write well.');
    await expect.element(field('Name')).toHaveValue('Editor');
  });

  it('asks before it is left with changes that are not saved, and not without', async () => {
    await show(writer.id);
    await field('Name').fill('Editor');

    await agentsLink.click();
    await button('Stay').click();
    await expect.element(field('Name')).toHaveValue('Editor');
    await agentsLink.click();
    await button('Leave').click();

    await expect.element(elsewhere).toBeVisible();
  });

  it('is left at once when the changes were discarded', async () => {
    await show(writer.id);
    await field('Name').fill('Editor');

    await button('Discard changes').click();
    await expect.element(field('Name')).toHaveValue('Writer');
    await agentsLink.click();

    await expect.element(elsewhere).toBeVisible();
  });

  it('deletes the agent only once that is confirmed', async () => {
    const remove = vi.fn(() => Promise.resolve());
    await show(writer.id, { remove });

    expect(
      page
        .getByRole('banner')
        .getByRole('button', { name: /Delete/ })
        .elements()
    ).toHaveLength(0);
    await page.getByRole('region', { name: 'Delete this agent' }).getByRole('button', { name: 'Delete agent' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Delete Writer?' });
    await expect.element(dialog).toBeVisible();
    expect(remove).not.toHaveBeenCalled();
    await dialog.getByRole('button', { name: 'Delete' }).click();

    expect(remove).toHaveBeenCalledExactlyOnceWith(writer.id);
  });

  it('leads back to the agents when its own is gone, also with changes that were not saved', async () => {
    await show(writer.id);
    await field('Name').fill('Editor');

    tell([claude, codex]);

    await expect.element(elsewhere).toBeVisible();
    expect(window.location.hash).toBe('#/agents');
  });

  it('lets a built-in agent be seen, and not changed or deleted', async () => {
    await show(claude.id);

    await expect.element(page.getByText(/This agent is built in/)).toBeVisible();
    expect(page.getByRole('textbox').elements()).toHaveLength(0);
    expect(page.getByRole('button', { name: /Delete/ }).elements()).toHaveLength(0);
  });
});
