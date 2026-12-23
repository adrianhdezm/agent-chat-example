import { useEffect, useReducer } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';

import { type Agent, MODELS } from '@cortex/protocol';

import { failed, succeeded } from '~/lib/action-result';
import { AgentPage } from '~/pages/agent.page';
import { AGENT_PATH, pathOfAgent } from '~/paths';

import { PageFrame } from '../utils/page-frame';
import { renderRoutes } from '../utils/render-routes';
import { agentOf, claude, codex } from '../utils/stub-api';
import type { AgentListStub } from '../utils/stub-contexts';
import { StubContexts } from '../utils/stub-contexts';

const writer = { ...agentOf(3, 'Writer', 'codex'), model: 'gpt-6.2-sol', instructions: 'Write.' };

/** The agents, as the server tells of them. */
let tell: (agents: readonly Agent[]) => void;

function Screen(stubs: Partial<AgentListStub>) {
  const [agents, setAgents] = useReducer((_agents: readonly Agent[], next: readonly Agent[]) => next, [claude, codex, writer]);
  useEffect(() => {
    tell = setAgents;
  }, []);
  return (
    <StubContexts agents={{ agents, ...stubs }}>
      <PageFrame>
        <AgentPage />
      </PageFrame>
    </StubContexts>
  );
}

const show = (agentId: string, stubs: Partial<AgentListStub> = {}) => {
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
      return Promise.resolve(succeeded({ ...writer, name: 'Editor' }));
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
      { name: 'Editor', harness: 'codex', model: 'gpt-6.2-sol', instructions: 'Write.' },
      writer.id
    );
  });

  it('offers the models of what the agent runs on, and starts from the default when that changes', async () => {
    // Arrange
    const save = vi.fn(() => Promise.resolve(succeeded(writer)));
    await show(writer.id, { save });
    const model = page.getByRole('combobox', { name: 'Model' });
    const pick = async (name: string) => {
      await page.getByRole('option', { name, exact: true }).click();
    };

    // Act and assert
    await expect.element(model).toMatchTextContent(/^gpt-6\.2-sol/);
    await page.getByRole('combobox', { name: 'Runs on' }).click();
    await pick('Claude');
    await expect.element(model).toMatchTextContent(/^Claude's default/);
    await model.click();
    await expect
      .poll(() =>
        page
          .getByRole('option')
          .elements()
          .map(({ textContent }) => textContent)
      )
      .toEqual(["Claude's default", ...MODELS.claude]);
    await pick('claude-opus-5-6');
    await expect.element(model).toMatchTextContent(/^claude-opus-5-6/);
    await button('Save').click();

    expect(save).toHaveBeenCalledExactlyOnceWith(
      { name: 'Writer', harness: 'claude', model: 'claude-opus-5-6', instructions: 'Write.' },
      writer.id
    );
  });

  it('shows a model that is no longer offered, and asks for another when it is saved', async () => {
    const save = vi.fn(() => Promise.resolve(succeeded(writer)));
    await show(writer.id, { save });
    tell([claude, codex, { ...writer, model: 'gpt-5' }]);
    const model = page.getByRole('combobox', { name: 'Model' });
    await expect.element(model).toMatchTextContent(/^gpt-5/);

    await field('Name').fill('Editor');
    await button('Save').click();
    await expect.element(page.getByRole('alert')).toHaveTextContent('This model is no longer offered. Pick another.');
    await model.click();
    await page.getByRole('option', { name: "Codex's default" }).click();
    await button('Save').click();

    expect(save).toHaveBeenCalledExactlyOnceWith({ name: 'Editor', harness: 'codex', model: null, instructions: 'Write.' }, writer.id);
  });

  it('keeps what was typed, with why, when the server refuses', async () => {
    await show(writer.id, { save: () => Promise.resolve(failed('There is already an agent named Claude')) });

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
    const remove = vi.fn(() => Promise.resolve(succeeded()));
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
