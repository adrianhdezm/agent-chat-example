import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { succeeded } from '~/lib/action-result';
import { GeneralSettingsPage } from '~/pages/general-settings.page';

import { PageFrame } from '../utils/page-frame';
import { bothHarnesses } from '../utils/stub-api';
import { type AgentListStub, StubContexts } from '../utils/stub-contexts';

const show = (agents: Partial<AgentListStub> = {}) =>
  render(
    <StubContexts agents={agents}>
      <PageFrame>
        <GeneralSettingsPage />
      </PageFrame>
    </StubContexts>
  );

const setting = (name: string) => page.getByRole('combobox', { name });
const option = (name: string | RegExp) => page.getByRole('option', { name });

describe('general-settings-page', () => {
  it.each([
    { name: 'Agent for new threads', current: 'Claude', picked: 'Codex', saved: ['codex', { isDefault: true }] },
    { name: 'Default Codex model', current: 'gpt-6.1-sol', picked: 'gpt-6-luna', saved: ['codex', { defaultModel: 'gpt-6-luna' }] }
  ])('shows $name, and saves another as it is picked', async ({ name, current, picked, saved }) => {
    const changeHarness = vi.fn(() => Promise.resolve(succeeded()));
    await show({ changeHarness });

    await expect.element(setting(name)).toMatchTextContent(new RegExp(current));
    await setting(name).click();
    await option(picked).click();

    expect(changeHarness.mock.calls).toEqual([saved]);
  });

  it('does not offer an agent the server cannot run for new threads', async () => {
    const [claude, codex] = bothHarnesses.harnesses;
    await show({
      harnesses: { ...bothHarnesses, harnesses: [claude, { ...codex, isAvailable: false }] as typeof bothHarnesses.harnesses }
    });

    await setting('Agent for new threads').click();

    await expect.element(option(/Codex.*Not set up/)).toBeDisabled();
  });

  it('says that the settings load, and why when they cannot be read', async () => {
    const screen = await show({ status: 'loading', harnesses: null });
    await expect.element(page.getByRole('status')).toHaveTextContent('Loading settings');

    await screen.rerender(
      <StubContexts agents={{ status: 'failed', harnesses: null, error: 'Could not load the agents' }}>
        <GeneralSettingsPage />
      </StubContexts>
    );

    await expect.element(page.getByText('Could not load the agents')).toBeVisible();
    expect(page.getByRole('status').elements()).toHaveLength(0);
  });
});
