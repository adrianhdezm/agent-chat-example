import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { succeeded } from '~/lib/action-result';
import { GeneralSettingsPage } from '~/pages/general-settings.page';

import { stubNotification } from '../utils/fake-notification';
import { PageFrame } from '../utils/page-frame';
import { harnessesWith } from '../utils/stub-api';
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
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('turns notifications on once the browser allows them, keeps that, and turns them off', async () => {
    stubNotification('default');
    const toggle = page.getByRole('switch', { name: 'Notifications' });
    const screen = await show();
    await expect.element(toggle).not.toBeChecked();

    await toggle.click();
    await expect.element(toggle).toBeChecked();
    await screen.unmount();
    await show();
    await expect.element(toggle).toBeChecked();
    await toggle.click();

    await expect.element(toggle).not.toBeChecked();
  });

  it('says how to allow notifications when the browser blocks them', async () => {
    stubNotification('default', 'denied');
    await show();

    await page.getByRole('switch', { name: 'Notifications' }).click();

    await expect.element(page.getByText(/^This browser blocks notifications/)).toBeVisible();
    await expect.element(page.getByRole('switch', { name: 'Notifications' })).toBeDisabled();
  });

  it.each([
    { name: 'Agent for new threads', current: 'Claude', picked: 'Codex', saved: ['codex', { isDefault: true }] },
    { name: 'Default Codex model', current: 'GPT-6.1 Sol', picked: 'GPT-6 Luna', saved: ['codex', { defaultModel: 'gpt-6-luna' }] }
  ])('shows $name, and saves another as it is picked', async ({ name, current, picked, saved }) => {
    const changeHarness = vi.fn(() => Promise.resolve(succeeded()));
    await show({ changeHarness });

    await expect.element(setting(name)).toMatchTextContent(new RegExp(current));
    await setting(name).click();
    await option(picked).click();

    expect(changeHarness.mock.calls).toEqual([saved]);
  });

  it('does not offer an agent the server cannot run for new threads', async () => {
    await show({ harnesses: harnessesWith('ready', 'not_set_up') });

    await setting('Agent for new threads').click();

    await expect.element(option(/Codex.*Not set up/)).toBeDisabled();
    expect(setting('Default Codex model').elements()).toHaveLength(0);
  });

  it('leads to where an agent is set up when there is none to pick', async () => {
    await show({ harnesses: harnessesWith('refused', 'not_set_up') });

    await expect.element(page.getByRole('link', { name: 'Set up Claude or Codex' })).toBeVisible();
    expect(setting('Agent for new threads').elements()).toHaveLength(0);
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
