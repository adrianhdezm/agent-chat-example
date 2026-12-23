import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { EFFORTS } from '@cortex/protocol';

import { EffortPicker } from '~/components/effort-picker';

import { agentOf, claude, codex, threadOf } from '../utils/stub-api';
import type { OpenThreadStub } from '../utils/stub-contexts';
import { StubContexts } from '../utils/stub-contexts';

const thread = threadOf(1, 'Plans');
const reviewer = { ...agentOf(3, 'Reviewer', 'codex'), model: 'gpt-6-sol', effort: 'xhigh' } as const;

function Screen({ open, effort = null }: { readonly open?: Partial<OpenThreadStub>; readonly effort?: 'max' | null }) {
  return (
    <StubContexts
      threads={{ threads: [{ ...thread, effort }] }}
      open={{ threadId: thread.id, ...open }}
      agents={{ agents: [claude, codex, reviewer] }}
    >
      <EffortPicker />
    </StubContexts>
  );
}

const picker = () => page.getByRole('combobox', { name: 'Effort' });

/** The effort the picker shows, without its arrow, which the browser counts as text. */
const shown = () => picker().element().textContent.replace('▼', '');

describe('effort-picker', () => {
  it('shows the effort the thread’s model works with by its name, and picks another, also once something has been said', async () => {
    const chooseEffort = vi.fn();
    await render(<Screen open={{ chooseEffort, entries: [{ role: 'user', content: 'hi' }] }} />);
    await expect.poll(shown).toBe('medium');

    await picker().click();
    await expect
      .poll(() =>
        page
          .getByRole('option')
          .elements()
          .map(({ textContent }) => textContent)
      )
      .toEqual([...EFFORTS]);
    await page.getByRole('option', { name: 'max', exact: true }).click();

    expect(chooseEffort).toHaveBeenCalledExactlyOnceWith('max');
  });

  it.each([
    ['the one that was picked', { chosenEffort: 'low' }, null, 'low'],
    ['the one the thread asks for', {}, 'max', 'max'],
    ['the one the thread asks for, on another model that is picked', { chosenModel: 'claude-opus-5' }, 'max', 'max'],
    ['the own one of another model that is picked, when the thread asks for none', { chosenModel: 'claude-opus-5' }, null, 'high'],
    ['the one of the agent picked before the first message', { chosenAgentId: reviewer.id }, 'max', 'xhigh'],
    ['the own one of the model of the agent picked, when it asks for none', { chosenAgentId: codex.id }, 'max', 'low']
  ] as const)('shows %s', async (_case, open, effort, expected) => {
    await render(<Screen open={open} effort={effort} />);

    await expect.poll(shown).toBe(expected);
  });

  it('is not there for a model that takes no effort', async () => {
    await render(<Screen open={{ chosenModel: 'claude-haiku-4-5' }} />);

    expect(picker().elements()).toHaveLength(0);
  });
});
