import { afterEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';

import type { Agent } from '@cortex/protocol';

import { failed, succeeded } from '~/lib/action-result';
import { AgentsPage } from '~/pages/agents.page';

import { PageFrame } from '../utils/page-frame';
import { renderRoutes } from '../utils/render-routes';
import { agentOf, claude, codex, harnessesWith, mcpServerOf, skillOf } from '../utils/stub-api';
import type { AgentListStub } from '../utils/stub-contexts';
import { StubContexts } from '../utils/stub-contexts';

const writer: Agent = { ...agentOf(3, 'Writer', 'codex'), model: 'gpt-6.2-sol', instructions: 'Write.' };

const show = (agents: Partial<AgentListStub> = {}) =>
  renderRoutes([
    {
      path: '*',
      element: (
        <StubContexts agents={{ agents: [claude, codex, writer], ...agents }}>
          <PageFrame>
            <AgentsPage />
          </PageFrame>
        </StubContexts>
      )
    }
  ]);

const button = (name: string) => page.getByRole('button', { name, exact: true });
const field = (name: string) => page.getByRole('textbox', { name });
const card = (name: string) => page.getByRole('listitem').filter({ has: page.getByRole('link', { name, exact: true }) });

describe('agents-page', () => {
  afterEach(() => page.viewport(1280, 720));

  it('shows each agent on a card that leads to its page', async () => {
    await show();

    await expect.element(card('Writer')).toHaveTextContent('WriterCodex, gpt-6.2-sol, low effortWrite.');
    await expect
      .element(card('Claude'))
      .toHaveTextContent('ClaudeClaude, claude-opus-5-5, medium effortBuilt inNo instructions of its own.');
    await card('Writer').getByText('Write.', { exact: true }).click({ force: true });

    await expect.poll(() => window.location.hash).toBe(`#/agents/${writer.id}`);
  });

  it('names the skills and the MCP servers an agent has on its card, and says nothing of them for one that has none', async () => {
    const [notes, review] = [skillOf(1, 'release-notes'), skillOf(2, 'code-review')];
    const github = mcpServerOf(1, 'github');
    const skilled = { ...writer, skillIds: [notes.id, review.id], mcpServerIds: [github.id] };

    await renderRoutes([
      {
        path: '*',
        element: (
          <StubContexts
            agents={{ agents: [claude, skilled] }}
            skills={{ skills: [review, notes] }}
            mcpServers={{ servers: [github, mcpServerOf(2, 'tracker')] }}
          >
            <PageFrame>
              <AgentsPage />
            </PageFrame>
          </StubContexts>
        )
      }
    ]);

    await expect.element(card('Writer')).toMatchTextContent(/Skills: code-review, release-notesMCP servers: github$/);
    expect(
      card('Claude')
        .getByText(/Skills:|MCP servers:/)
        .elements()
    ).toHaveLength(0);
  });

  it('marks the agents the server cannot run, leaves out the built-in one, and leads to where it is set up', async () => {
    await show({ harnesses: harnessesWith('ready', 'not_set_up') });

    await expect.element(card('Writer').getByText('Not set up')).toBeVisible();
    expect(card('Claude').getByText('Not set up').elements()).toHaveLength(0);
    expect(card('Codex').elements()).toHaveLength(0);
    await page.getByRole('link', { name: 'Set up Codex' }).click();
    await expect.poll(() => window.location.hash).toBe('#/settings/agent-runners');
  });

  it('makes an agent in a dialog, ready to type in and on the model of what it runs on, which closes once it is saved', async () => {
    // Arrange
    const save = vi.fn(() => Promise.resolve(succeeded(writer)));
    await show({ save });

    // Act
    await button('New agent').click();
    await expect.element(field('Name')).toHaveFocus();
    await field('Name').fill(' Reviewer ');
    await page.getByRole('combobox', { name: 'Runs on' }).click();
    await page.getByRole('option', { name: 'Codex' }).click();
    await field('Instructions').fill('Review code.');
    await button('Create').click();

    // Assert
    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
    expect(save).toHaveBeenCalledExactlyOnceWith(
      {
        name: 'Reviewer',
        harness: 'codex',
        model: 'gpt-6.1-sol',
        effort: 'low',
        instructions: 'Review code.',
        skillIds: [],
        mcpServerIds: []
      },
      undefined
    );
  });

  it.each([
    ['on a desktop', 1280],
    ['on a phone', 390]
  ])('keeps its buttons in the dialog beside a long link in the instructions %s', async (_case, width) => {
    await page.viewport(width, 800);
    await show();

    await button('New agent').click();
    await field('Instructions').fill(`https://example.com/${'a'.repeat(600)}`);

    const dialog = page.getByRole('dialog').element().getBoundingClientRect();
    expect(button('Create').element().getBoundingClientRect().right).toBeLessThan(dialog.right);
    expect(field('Instructions').element().getBoundingClientRect().right).toBeLessThan(dialog.right);
  });

  it('keeps Create in reach in the dialog when the skills make it longer than the screen', async () => {
    // Arrange
    await page.viewport(1280, 600);
    const save = vi.fn(() => Promise.resolve(succeeded(writer)));
    const skills = Array.from({ length: 9 }, (_, index) => skillOf(index + 1, `skill-${String(index + 1)}`));
    await renderRoutes([
      {
        path: '*',
        element: (
          <StubContexts agents={{ agents: [claude], save }} skills={{ skills }}>
            <PageFrame>
              <AgentsPage />
            </PageFrame>
          </StubContexts>
        )
      }
    ]);

    // Act
    await button('New agent').click();
    await field('Name').fill('Reviewer');
    await page.getByRole('checkbox', { name: 'skill-9' }).click();
    await button('Create').click();

    // Assert
    expect(save).toHaveBeenCalledOnce();
    expect(save.mock.calls[0]).toMatchObject([{ name: 'Reviewer', skillIds: [skills[8]?.id] }, undefined]);
  });

  it('stays in the dialog with why when the server refuses', async () => {
    await show({ save: () => Promise.resolve(failed('There is already an agent named Claude')) });

    await button('New agent').click();
    await field('Name').fill('Claude');
    await button('Create').click();

    await expect.element(page.getByRole('alert')).toHaveTextContent('There is already an agent named Claude');
    await expect.element(field('Name')).toHaveValue('Claude');
  });
});
