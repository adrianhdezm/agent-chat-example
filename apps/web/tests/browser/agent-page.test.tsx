import { useEffect, useReducer } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';

import { type Agent, MODELS, MODEL_NAME, type NewAgent } from '@cortex/protocol';

import { failed, succeeded } from '~/lib/action-result';
import { AgentPage } from '~/pages/agent.page';
import { AGENT_PATH, pathOfAgent } from '~/paths';

import { PageFrame } from '../utils/page-frame';
import { renderRoutes } from '../utils/render-routes';
import { agentOf, claude, codex, mcpServerOf, skillOf } from '../utils/stub-api';
import type { AgentListStub } from '../utils/stub-contexts';
import { StubContexts } from '../utils/stub-contexts';

const review = skillOf(2, 'code-review');
const notes = skillOf(1, 'release-notes');
const github = mcpServerOf(1, 'github');
const tracker = mcpServerOf(2, 'tracker');
const writer: Agent = { ...agentOf(3, 'Writer', 'codex'), model: 'gpt-6.2-sol', instructions: 'Write.' };

/** The agents, as the server tells of them. */
let tell: (agents: readonly Agent[]) => void;

function Screen(stubs: Partial<AgentListStub>) {
  const [agents, setAgents] = useReducer((_agents: readonly Agent[], next: readonly Agent[]) => next, [claude, codex, writer]);
  useEffect(() => {
    tell = setAgents;
  }, []);
  return (
    <StubContexts agents={{ agents, ...stubs }} skills={{ skills: [review, notes] }} mcpServers={{ servers: [github, tracker] }}>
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
const skill = (name: string) => page.getByRole('checkbox', { name });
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
      { name: 'Editor', harness: 'codex', model: 'gpt-6.2-sol', effort: 'low', instructions: 'Write.', skillIds: [], mcpServerIds: [] },
      writer.id
    );
  });

  it('offers the models of what the agent runs on, and starts from the one that runs on when that changes', async () => {
    // Arrange
    const save = vi.fn(() => Promise.resolve(succeeded(writer)));
    await show(writer.id, { save });
    const model = page.getByRole('combobox', { name: 'Model' });
    const pick = async (name: string) => {
      await page.getByRole('option', { name, exact: true }).click();
    };

    // Act and assert
    await expect.element(model).toMatchTextContent(/^GPT-6\.2 Sol/);
    await page.getByRole('combobox', { name: 'Runs on' }).click();
    await pick('Claude');
    await expect.element(model).toMatchTextContent(/^Opus 5\.5/);
    await model.click();
    await expect
      .poll(() =>
        page
          .getByRole('option')
          .elements()
          .map(({ textContent }) => textContent)
      )
      .toEqual(MODELS.claude.map((id) => MODEL_NAME[id]));
    await pick('Opus 5.6');
    await expect.element(model).toMatchTextContent(/^Opus 5\.6/);
    await button('Save').click();

    expect(save).toHaveBeenCalledExactlyOnceWith(
      {
        name: 'Writer',
        harness: 'claude',
        model: 'claude-opus-5-6',
        effort: 'medium',
        instructions: 'Write.',
        skillIds: [],
        mcpServerIds: []
      },
      writer.id
    );
  });

  it('starts from the model of what it runs on each time that changes, also once its models were shown', async () => {
    // Arrange
    await show(writer.id);
    const model = page.getByRole('combobox', { name: 'Model' });
    const pick = async (field: string, option: string) => {
      await page.getByRole('combobox', { name: field }).click();
      await page.getByRole('option', { name: option, exact: true }).click();
    };

    // Act and assert
    await pick('Model', 'GPT-6.3 Astra');
    await pick('Runs on', 'Claude');
    await expect.element(model).toMatchTextContent(/^Opus 5\.5/);
    await pick('Runs on', 'Codex');
    await expect.element(model).toMatchTextContent(/^GPT-6\.1 Sol/);
  });

  it('starts from the effort of the model when that changes, takes another, and has none for a model that takes none', async () => {
    // Arrange
    const save = vi.fn(() => Promise.resolve(succeeded(writer)));
    await show(writer.id, { save });
    const effort = page.getByRole('combobox', { name: 'Effort' });
    const pick = async (field: string, option: string) => {
      await page.getByRole('combobox', { name: field }).click();
      await page.getByRole('option', { name: option, exact: true }).click();
    };

    // Act and assert
    await expect.element(effort).toMatchTextContent(/^Low/);
    await pick('Effort', 'Max');
    await pick('Model', 'GPT-6 Sol');
    await expect.element(effort).toMatchTextContent(/^Medium/);
    await pick('Runs on', 'Claude');
    await pick('Model', 'Haiku 4.5');
    await expect.element(effort).toMatchTextContent(/^This model takes none/);
    await expect.element(effort).toBeDisabled();
    await pick('Model', 'Opus 5');
    await expect.element(effort).toMatchTextContent(/^High/);
    await pick('Effort', 'Extra high');
    await button('Save').click();

    expect(save).toHaveBeenCalledExactlyOnceWith(
      {
        name: 'Writer',
        harness: 'claude',
        model: 'claude-opus-5',
        effort: 'xhigh',
        instructions: 'Write.',
        skillIds: [],
        mcpServerIds: []
      },
      writer.id
    );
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

  it('gives an agent the skills that are picked, in the order they are listed, and takes one from it', async () => {
    // Arrange
    const save = vi.fn(({ skillIds }: NewAgent) => {
      tell([claude, codex, { ...writer, skillIds }]);
      return Promise.resolve(succeeded({ ...writer, skillIds }));
    });
    await show(writer.id, { save });
    tell([claude, codex, { ...writer, skillIds: [notes.id] }]);
    await expect.element(skill('release-notes')).toBeChecked();
    await expect.element(skill('code-review')).not.toBeChecked();

    // Act
    await skill('code-review').click();
    await button('Save').click();
    await skill('release-notes').click();
    await button('Save').click();

    // Assert
    const saved = { name: 'Writer', harness: 'codex', model: 'gpt-6.2-sol', effort: 'low', instructions: 'Write.', mcpServerIds: [] };
    expect(save.mock.calls).toEqual([
      [{ ...saved, skillIds: [review.id, notes.id] }, writer.id],
      [{ ...saved, skillIds: [review.id] }, writer.id]
    ]);
  });

  it('says what each skill does beside it', async () => {
    await show(writer.id);

    await expect.element(skill('release-notes')).toHaveAccessibleDescription('What release-notes does.');
  });

  it('lets the skills of a built-in agent change, and nothing else of it', async () => {
    // Arrange
    const change = vi.fn(() => Promise.resolve(succeeded({ ...claude, skillIds: [notes.id] })));
    await show(claude.id, { change });

    // Act and assert
    await expect.element(page.getByText(/This agent is built in: only its skills and its MCP servers can be changed/)).toBeVisible();
    expect(page.getByRole('textbox').elements()).toHaveLength(0);
    expect(page.getByRole('button', { name: /Delete/ }).elements()).toHaveLength(0);
    await expect.element(button('Save')).toHaveAttribute('aria-disabled', 'true');
    await skill('release-notes').click();
    await button('Save').click();

    expect(change).toHaveBeenCalledExactlyOnceWith(claude.id, { skillIds: [notes.id], mcpServerIds: [] });
  });

  it.each([
    ['of your own', writer],
    ['that is built in', claude]
  ])('gives an agent %s the MCP servers that are picked, each shown with its address', async (_case, agent) => {
    // Arrange
    const held = { ...agent, mcpServerIds: [tracker.id] };
    const save = vi.fn(() => Promise.resolve(succeeded(held)));
    const change = vi.fn(() => Promise.resolve(succeeded(held)));
    await show(agent.id, { save, change });
    tell([claude, codex, writer].map((other) => (other.id === agent.id ? held : other)));
    const server = (name: string) => page.getByRole('group', { name: 'MCP servers' }).getByRole('checkbox', { name });
    await expect.element(server('tracker')).toBeChecked();
    await expect.element(server('github')).toHaveAccessibleDescription(github.url);

    // Act
    await server('github').click();
    await button('Save').click();

    // Assert
    const [asked] = [...save.mock.calls, ...change.mock.calls].map((call: readonly unknown[]) =>
      call.find((part) => typeof part === 'object')
    );
    expect(asked).toMatchObject({ skillIds: [], mcpServerIds: [github.id, tracker.id] });
  });
});
