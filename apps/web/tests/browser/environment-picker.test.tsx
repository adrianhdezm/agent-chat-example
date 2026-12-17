import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import type { Environment, Thread } from '@cortex/protocol';

import { EnvironmentPicker } from '~/components/environment-picker';
import type { OpenThreadContextValue } from '~/contexts/open-thread-context';

import { renderRoutes } from '../utils/render-routes';
import { defaultEnvironment, environmentOf, threadOf } from '../utils/stub-api';
import { StubContexts } from '../utils/stub-contexts';

const app = environmentOf(2, 'App');
const plans = threadOf(1, 'Plans');

interface ScreenProps {
  readonly open?: Partial<OpenThreadContextValue>;
  readonly environments?: readonly Environment[];
  readonly thread?: Thread;
}

function Screen({ open, environments = [defaultEnvironment, app], thread = plans }: ScreenProps) {
  return (
    <StubContexts threads={{ threads: [thread] }} open={{ threadId: thread.id, ...open }} environments={{ environments }}>
      <EnvironmentPicker />
    </StubContexts>
  );
}

const picker = () => page.getByRole('combobox', { name: 'Environment' });

/** The environment the picker shows, without its arrow, which the browser counts as text. */
const shown = () => picker().element().textContent.replace('▼', '');

describe('environment-picker', () => {
  it('shows the default environment, and picks another before the first message', async () => {
    const chooseEnvironment = vi.fn();
    await render(<Screen open={{ chooseEnvironment }} />);
    await expect.poll(shown).toBe('Default');

    await picker().click();
    await page.getByRole('option', { name: 'App' }).click();

    expect(chooseEnvironment).toHaveBeenCalledExactlyOnceWith(app.id);
  });

  it('shows the environment that was picked', async () => {
    await render(<Screen open={{ chosenEnvironmentId: app.id }} />);

    await expect.poll(shown).toBe('App');
  });

  it('only says the environment once something has been said', async () => {
    await render(<Screen open={{ entries: [{ role: 'user', content: 'hi' }] }} />);

    await expect.element(page.getByText('Environment: Default')).toBeVisible();
    expect(picker().elements()).toHaveLength(0);
  });

  it('leaves out an archived one, and leads to the page where they are managed', async () => {
    const chooseEnvironment = vi.fn();
    const environments = [defaultEnvironment, app, { ...environmentOf(3, 'Attic'), isArchived: true }];
    await renderRoutes([{ path: '*', element: <Screen open={{ chooseEnvironment }} environments={environments} /> }]);

    await picker().click();
    await expect.element(page.getByRole('option', { name: 'App' })).toBeVisible();
    expect(page.getByRole('option', { name: 'Attic' }).elements()).toHaveLength(0);
    await page.getByRole('option', { name: 'Manage environments…' }).click();

    await expect.poll(() => window.location.hash).toBe('#/environments');
    expect(chooseEnvironment).not.toHaveBeenCalled();
  });

  it.each([
    ['there is only the default one', { environments: [defaultEnvironment] }],
    ['the thread is from before there were any', { thread: { ...plans, environment: null } }]
  ])('is not there when %s', async (_case, props) => {
    const { container } = await render(<Screen {...props} />);

    expect(container.textContent).toBe('');
  });
});
