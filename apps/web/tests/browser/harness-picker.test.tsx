import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import type { Harnesses } from '@agent-chat/protocol';

import { HarnessPicker } from '~/components/harness-picker';
import type { ThreadEntry } from '~/lib/open-thread';

import { threadOf } from '../utils/stub-api';
import { StubContexts } from '../utils/stub-contexts';

const thread = threadOf(1, 'Plans');

const bothHarnesses: Harnesses = {
  harnesses: [
    { id: 'claude', isAvailable: true },
    { id: 'codex', isAvailable: true }
  ],
  defaultHarness: 'claude'
};

function Screen({
  entries = [],
  harnesses = bothHarnesses,
  chooseHarness = () => undefined
}: {
  readonly entries?: readonly ThreadEntry[];
  readonly harnesses?: Harnesses;
  readonly chooseHarness?: (harness: 'claude' | 'codex') => void;
}) {
  return (
    <StubContexts threads={{ threads: [thread], harnesses }} open={{ threadId: thread.id, entries, chooseHarness }}>
      <HarnessPicker />
    </StubContexts>
  );
}

const picker = () => page.getByRole('combobox', { name: 'Agent' });

describe('harness-picker', () => {
  it('shows the thread’s harness, and picks another before the first message', async () => {
    const chooseHarness = vi.fn();
    await render(<Screen chooseHarness={chooseHarness} />);
    await expect.element(picker()).toBeVisible();
    expect(picker().element().textContent).toContain('Claude');

    await picker().click();
    await page.getByRole('option', { name: 'Codex' }).click();

    expect(chooseHarness).toHaveBeenCalledWith('codex');
  });

  it('only says the harness once something has been said', async () => {
    await render(<Screen entries={[{ role: 'user', content: 'hi' }]} />);

    await expect.element(page.getByText('Agent: Claude')).toBeVisible();
    expect(picker().elements()).toHaveLength(0);
  });

  it('shows a harness the server has no credentials for, which cannot be picked', async () => {
    const harnesses: Harnesses = {
      ...bothHarnesses,
      harnesses: [
        { id: 'claude', isAvailable: true },
        { id: 'codex', isAvailable: false }
      ]
    };
    await render(<Screen harnesses={harnesses} />);

    await picker().click();

    await expect.element(page.getByRole('option', { name: 'Codex Not set up' })).toHaveAttribute('aria-disabled', 'true');
  });
});
