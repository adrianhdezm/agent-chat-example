import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page, userEvent } from 'vitest/browser';

import { MODELS } from '@cortex/protocol';

import { ModelPicker } from '~/components/model-picker';

import { agentOf, claude, codex, threadOf } from '../utils/stub-api';
import type { OpenThreadStub } from '../utils/stub-contexts';
import { StubContexts } from '../utils/stub-contexts';

const thread = threadOf(1, 'Plans');
const reviewer = { ...agentOf(3, 'Reviewer', 'codex'), model: 'gpt-6.2-sol' as const };

function Screen({ open }: { readonly open?: Partial<OpenThreadStub> }) {
  return (
    <StubContexts threads={{ threads: [thread] }} open={{ threadId: thread.id, ...open }} agents={{ agents: [claude, codex, reviewer] }}>
      <ModelPicker />
    </StubContexts>
  );
}

const picker = () => page.getByRole('combobox', { name: 'Model' });

/** The model the picker shows, without its arrow, which the browser counts as text. */
const shown = () => picker().element().textContent.replace('▼', '');

const options = () =>
  page
    .getByRole('option')
    .elements()
    .map(({ textContent }) => textContent);

describe('model-picker', () => {
  it('shows the thread’s model by its name, and picks another of its harness, also once something has been said', async () => {
    const chooseModel = vi.fn();
    await render(<Screen open={{ chooseModel, entries: [{ role: 'user', content: 'hi' }] }} />);
    await expect.poll(shown).toBe('claude-opus-5-5');

    await picker().click();
    await expect.poll(options).toEqual([...MODELS.claude]);
    await page.getByRole('option', { name: 'claude-fable-5-2', exact: true }).click();

    expect(chooseModel).toHaveBeenCalledExactlyOnceWith('claude-fable-5-2');
  });

  it('shows the model that was picked', async () => {
    await render(<Screen open={{ chosenModel: 'claude-fable-5-2' }} />);

    await expect.poll(shown).toBe('claude-fable-5-2');
  });

  it.each([
    ['its own', reviewer, 'gpt-6.2-sol'],
    ['the one of its harness when it names none', codex, 'gpt-6.1-sol']
  ])('shows the model of the agent picked before the first message, %s, with the models of its harness', async (_case, agent, model) => {
    await render(<Screen open={{ chosenAgentId: agent.id }} />);
    await expect.poll(shown).toBe(model);

    await picker().click();

    await expect.poll(options).toEqual([...MODELS.codex]);
  });

  it('picks nothing by itself when another agent is picked, also once its models were shown', async () => {
    // Arrange
    const chooseModel = vi.fn();
    const screen = await render(<Screen open={{ chooseModel }} />);
    await picker().click();
    await userEvent.keyboard('{Escape}');

    // Act
    await screen.rerender(<Screen open={{ chooseModel, chosenAgentId: reviewer.id }} />);
    await expect.poll(shown).toBe('gpt-6.2-sol');
    await screen.rerender(<Screen open={{ chooseModel, chosenAgentId: claude.id }} />);

    // Assert
    await expect.poll(shown).toBe('claude-opus-5-5');
    expect(chooseModel).not.toHaveBeenCalled();
  });

  it('goes by the thread’s own agent once something has been said, whichever was picked', async () => {
    await render(<Screen open={{ chosenAgentId: reviewer.id, entries: [{ role: 'user', content: 'hi' }] }} />);

    await expect.poll(shown).toBe('claude-opus-5-5');
  });
});
