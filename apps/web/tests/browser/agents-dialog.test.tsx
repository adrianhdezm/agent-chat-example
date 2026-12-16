import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { AgentsDialog } from '~/components/agents-dialog';
import type { AgentListContextValue } from '~/contexts/agent-list-context';

import { agentOf, claude, codex } from '../utils/stub-api';
import { StubContexts } from '../utils/stub-contexts';

const writer = { ...agentOf(3, 'Writer', 'codex'), model: 'gpt-x', instructions: 'Write.' };

function Screen(agents: Partial<AgentListContextValue>) {
  return (
    <StubContexts agents={{ agents: [claude, codex, writer], isManaging: true, ...agents }}>
      <AgentsDialog />
    </StubContexts>
  );
}

const button = (name: string) => page.getByRole('button', { name, exact: true });
const field = (name: string) => page.getByRole('textbox', { name });

describe('agents-dialog', () => {
  it('lists the agents, and lets only those someone made be changed or deleted', async () => {
    await render(<Screen />);

    await expect.element(page.getByRole('listitem').filter({ hasText: 'Writer' })).toHaveTextContent('WriterCodex, gpt-x');
    await expect.element(button('Edit Writer')).toBeVisible();
    await expect.element(button('Delete Writer')).toBeVisible();
    expect(button('Edit Claude').elements()).toHaveLength(0);
    expect(button('Delete Codex').elements()).toHaveLength(0);
  });

  it('makes an agent, with no model for the default, and goes back to the list', async () => {
    // Arrange
    const save = vi.fn(() => Promise.resolve(undefined));
    await render(<Screen save={save} />);

    // Act
    await button('New agent').click();
    await field('Name').fill(' Reviewer ');
    await page.getByRole('combobox', { name: 'Runs on' }).click();
    await page.getByRole('option', { name: 'Codex' }).click();
    await field('Instructions').fill('Review code.');
    await button('Create').click();

    // Assert
    await expect.element(button('New agent')).toBeVisible();
    expect(save).toHaveBeenCalledExactlyOnceWith(
      { name: 'Reviewer', harness: 'codex', model: null, instructions: 'Review code.' },
      undefined
    );
  });

  it.each(['New agent', 'Edit Writer'])('puts the cursor in the name on "%s"', async (opener) => {
    await render(<Screen />);

    await button(opener).click();

    await expect.element(field('Name')).toHaveFocus();
  });

  it('changes an agent from what it is, and stays on the form with why when the server refuses', async () => {
    // Arrange
    const save = vi.fn(() => Promise.resolve('There is already an agent named Claude'));
    await render(<Screen save={save} />);

    // Act
    await button('Edit Writer').click();
    await expect.element(field('Instructions')).toHaveValue('Write.');
    await field('Name').fill('Claude');
    await button('Save').click();

    // Assert
    await expect.element(page.getByRole('alert')).toHaveTextContent('There is already an agent named Claude');
    await expect.element(field('Name')).toHaveValue('Claude');
    expect(save).toHaveBeenCalledWith({ name: 'Claude', harness: 'codex', model: 'gpt-x', instructions: 'Write.' }, writer.id);
  });

  it.each([
    ['Name', ' ', 'Give the agent a name of up to 50 characters.'],
    ['Model', 'two words', 'Write the model as its maker names it, without spaces.']
  ])('says what is wrong with the %s before it asks the server', async (name, value, message) => {
    const save = vi.fn();
    await render(<Screen save={save} />);
    await button('Edit Writer').click();

    await field(name).fill(value);
    await button('Save').click();

    await expect.element(page.getByRole('alert')).toHaveTextContent(message);
    expect(save).not.toHaveBeenCalled();
  });

  it('deletes an agent only once that is confirmed', async () => {
    const remove = vi.fn(() => Promise.resolve());
    await render(<Screen remove={remove} />);

    await button('Delete Writer').click();
    await expect.element(page.getByRole('alertdialog', { name: 'Delete Writer?' })).toBeVisible();
    expect(remove).not.toHaveBeenCalled();
    await button('Delete').click();

    expect(remove).toHaveBeenCalledExactlyOnceWith(writer.id);
  });
});
