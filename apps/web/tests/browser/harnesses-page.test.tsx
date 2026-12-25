import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { SettingsLayout } from '~/layouts/settings.layout';
import { type ActionResult, succeeded } from '~/lib/action-result';
import { HarnessesPage } from '~/pages/harnesses.page';

import { PageFrame } from '../utils/page-frame';
import { harnessesWith } from '../utils/stub-api';
import { type AgentListStub, StubContexts } from '../utils/stub-contexts';

const show = (agents: Partial<AgentListStub>) =>
  render(
    <StubContexts agents={agents}>
      <PageFrame>
        <HarnessesPage />
      </PageFrame>
    </StubContexts>
  );

const part = (name: string) => page.getByRole('region', { name });

describe('harnesses-page', () => {
  afterEach(() => page.viewport(1280, 720));

  it('says which is set up, and how to set up the one that is not', async () => {
    await show({ harnesses: harnessesWith('ready', 'not_set_up') });

    await expect.element(part('Claude').getByText('Connected')).toBeVisible();
    expect(part('Claude').getByText('ANTHROPIC_API_KEY=', { exact: true }).elements()).toHaveLength(0);
    await expect.element(part('Codex').getByText('Not set up')).toBeVisible();
    await expect.element(part('Codex').getByText(/CODEX_HOME='\/cortex\/data\/codex' .* codex login/)).toBeVisible();
    await expect.element(part('Codex').getByText('OPENAI_API_KEY=', { exact: true })).toBeVisible();
  });

  it.each([
    ['refused', 'Login refused', true],
    ['checking', 'Checking…', false],
    ['unverified', 'Not checked', false]
  ] as const)('says of a login that is %s "%s"', async (status, label, isHelpShown) => {
    await show({ harnesses: harnessesWith(status, 'ready') });

    await expect.element(part('Claude').getByText(label)).toBeVisible();
    expect(part('Claude').getByText('ANTHROPIC_API_KEY=', { exact: true }).elements()).toHaveLength(isHelpShown ? 1 : 0);
  });

  it('says how to use each through a gateway, also when it is connected another way', async () => {
    await show({ harnesses: harnessesWith('ready', 'not_set_up') });

    await expect.element(part('Codex').getByText(/CODEX_BASE_URL=\s+OPENAI_API_KEY=\s+CODEX_GATEWAY_NAME=/)).toBeVisible();
    await part('Claude').getByRole('button', { name: 'Connect another way' }).click();

    await expect.element(part('Claude').getByText(/ANTHROPIC_BASE_URL=\s+ANTHROPIC_AUTH_TOKEN=/)).toBeVisible();
  });

  it('has the logins tried again, and cannot be asked twice meanwhile', async () => {
    let finish: (result: ActionResult) => void = () => undefined;
    const checkHarnesses = vi.fn(() => new Promise<ActionResult>((resolve) => (finish = resolve)));
    await show({ checkHarnesses });
    const button = page.getByRole('button', { name: 'Check again' });

    await button.click();
    await expect.element(button).toBeDisabled();
    finish(succeeded());

    await expect.element(button).toBeEnabled();
    expect(checkHarnesses).toHaveBeenCalledOnce();
  });

  it('keeps its commands on the screen of a phone', async () => {
    await page.viewport(390, 800);
    await show({ harnesses: harnessesWith('not_set_up', 'not_set_up') });

    expect(part('Codex').element().getBoundingClientRect().right).toBeLessThanOrEqual(390);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
  });

  it('has its link in the settings on one line, as wide as a phone', async () => {
    await page.viewport(390, 800);
    await render(
      <StubContexts>
        <PageFrame>
          <SettingsLayout />
        </PageFrame>
      </StubContexts>
    );

    const height = (name: string) => page.getByRole('link', { name }).element().getBoundingClientRect().height;
    expect(height('Agent runners')).toBe(height('General'));
    expect(page.getByRole('link', { name: 'Tokens' }).element().getBoundingClientRect().right).toBeLessThanOrEqual(390);
  });
});
