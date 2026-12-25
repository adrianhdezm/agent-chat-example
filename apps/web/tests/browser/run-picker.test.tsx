import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page, userEvent } from 'vitest/browser';

import { MODELS, MODEL_NAME } from '@cortex/protocol';

import { RunPicker } from '~/components/run-picker';

import { agentOf, claude, codex, threadOf } from '../utils/stub-api';
import type { OpenThreadStub } from '../utils/stub-contexts';
import { StubContexts } from '../utils/stub-contexts';

const thread = threadOf(1, 'Plans');
const reviewer = { ...agentOf(3, 'Reviewer', 'codex'), model: 'gpt-6-sol', effort: 'xhigh' } as const;
const entries = [{ role: 'user', content: 'hi' }] as const;

function Screen({ open, effort = null }: { readonly open?: Partial<OpenThreadStub>; readonly effort?: 'max' | null }) {
  return (
    <StubContexts
      threads={{ threads: [{ ...thread, effort }] }}
      open={{ threadId: thread.id, ...open }}
      agents={{ agents: [claude, codex, reviewer] }}
    >
      <RunPicker />
    </StubContexts>
  );
}

const picker = () => page.getByRole('button', { name: /^Model and effort/ });
const models = () => page.getByRole('group', { name: 'Model' }).getByRole('menuitemradio');
const model = (name: string) => page.getByRole('menuitemradio', { name, exact: true });
const names = () =>
  models()
    .elements()
    .map((item) => document.getElementById(item.getAttribute('aria-labelledby') ?? '')?.textContent);

describe('run-picker', () => {
  it('picks another model and another effort without closing, also once something has been said', async () => {
    const chooseModel = vi.fn();
    const chooseEffort = vi.fn();
    await render(<Screen open={{ chooseModel, chooseEffort, entries }} />);

    await picker().click();
    await model('Fable 5.2').click();
    await model('Extra high').click();

    expect(chooseModel).toHaveBeenCalledExactlyOnceWith('claude-fable-5-2');
    expect(chooseEffort).toHaveBeenCalledExactlyOnceWith('xhigh');
  });

  it('offers the latest model of each family with what it is for, and the earlier versions once they are unfolded', async () => {
    await render(<Screen open={{ chosenModel: 'claude-opus-5-6' }} />);
    await picker().click();
    await expect.poll(names).toEqual(['Fable 5.2', 'Opus 5.6', 'Sonnet 5.6', 'Haiku 5.5']);
    await expect.element(model('Opus 5.6')).toHaveAccessibleDescription('Long-running coding and knowledge work');

    await page.getByRole('menuitem', { name: 'Earlier versions' }).click();

    await expect.poll(() => names().toSorted()).toEqual(MODELS.claude.map((id) => MODEL_NAME[id]).toSorted());
  });

  it('shows the earlier versions at once when one of them is picked', async () => {
    await render(<Screen open={{ chosenModel: 'claude-opus-5' }} />);

    await picker().click();

    await expect.element(model('Opus 5')).toBeChecked();
  });

  it.each([
    ['the thread’s, with the effort of that model', {}, null, 'Opus 5.5Medium'],
    ['the effort the thread asks for', {}, 'max', 'Opus 5.5Max'],
    ['another model that is picked, with the effort the thread asks for', { chosenModel: 'claude-opus-5' }, 'max', 'Opus 5Max'],
    [
      'another model that is picked, with its own effort when the thread asks for none',
      { chosenModel: 'claude-opus-5' },
      null,
      'Opus 5High'
    ],
    ['the effort that is picked', { chosenEffort: 'low' }, null, 'Opus 5.5Low'],
    ['what the agent picked before the first message has', { chosenAgentId: reviewer.id }, 'max', 'GPT-6 SolExtra high'],
    ['what the harness of the agent picked has, when it names none', { chosenAgentId: codex.id }, 'max', 'GPT-6.1 SolLow'],
    [
      'the thread’s own once something has been said, whichever agent was picked',
      { chosenAgentId: reviewer.id, entries },
      null,
      'Opus 5.5Medium'
    ],
    ['no effort for a model that takes none', { chosenModel: 'claude-haiku-4-5' }, 'max', 'Haiku 4.5']
  ] as const)('shows %s', async (_case, open, effort, expected) => {
    await render(<Screen open={open} effort={effort} />);

    await expect.poll(() => picker().element().textContent).toBe(`Model and effort: ${expected}`);
  });

  it('offers the models of the agent picked before the first message', async () => {
    await render(<Screen open={{ chosenAgentId: codex.id }} />);

    await picker().click();

    await expect.element(model('GPT-6.3 Astra')).toBeVisible();
    expect(model('Fable 5.2').elements()).toHaveLength(0);
  });

  it('says which effort is the model’s own, or that the model takes none', async () => {
    const screen = await render(<Screen open={{ chosenEffort: 'max' }} />);
    await picker().click();
    await expect.element(page.getByText('Opus 5.5’s default is Medium.', { exact: false })).toBeVisible();

    await screen.rerender(<Screen open={{ chosenModel: 'claude-haiku-4-5' }} />);

    await expect.element(page.getByText('Haiku 4.5 has no effort levels.')).toBeVisible();
    expect(page.getByRole('group', { name: 'Effort' }).elements()).toHaveLength(0);
  });

  it('changes the effort with left and right from a model, and stops at the last', async () => {
    const chooseEffort = vi.fn();
    const screen = await render(<Screen open={{ chooseEffort }} />);
    await picker().click();
    await userEvent.keyboard('{ArrowDown}{ArrowRight}{ArrowLeft}');
    expect(chooseEffort.mock.calls).toEqual([['high'], ['low']]);

    await screen.rerender(<Screen open={{ chooseEffort, chosenEffort: 'max' }} />);
    await userEvent.keyboard('{ArrowRight}');

    expect(chooseEffort).toHaveBeenCalledTimes(2);
    await expect.element(models().first()).toBeVisible();
  });

  it('moves the focus along the efforts with left and right', async () => {
    await render(<Screen />);
    await picker().click();
    await model('Medium').click();

    await userEvent.keyboard('{ArrowRight}');

    await expect.element(model('High')).toHaveFocus();
  });

  it('says from when a pick is used, and what it stops, only once something has been said', async () => {
    const note = page.getByText('That message stops any command still running in the thread.', { exact: false });
    const screen = await render(<Screen />);
    await picker().click();
    await expect.element(model('Fable 5.2')).toBeVisible();
    expect(note.elements()).toHaveLength(0);

    await screen.rerender(<Screen open={{ entries }} />);

    await expect.element(note).toBeVisible();
  });
});
