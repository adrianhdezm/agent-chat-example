import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';

import { EnvironmentPage } from '~/components/environment-page';
import { SidebarProvider } from '~/components/ui/sidebar';
import type { EnvironmentListContextValue } from '~/contexts/environment-list-context';
import { ENVIRONMENT_PATH, pathOfEnvironment } from '~/lib/environment-route';

import { renderRoutes } from '../utils/render-routes';
import { defaultEnvironment, environmentOf } from '../utils/stub-api';
import { StubContexts } from '../utils/stub-contexts';

const jira = { name: 'JIRA_PROJECT', value: 'ABC', description: 'Where our tickets are' };
const shop = { ...environmentOf(2, 'Shop'), description: 'The web shop.', variables: [jira] };
const old = { ...environmentOf(3, 'Attic'), isArchived: true };

const show = (environmentId: string, stubs: Partial<EnvironmentListContextValue> = {}) => {
  window.history.replaceState(null, '', `#${pathOfEnvironment(environmentId)}`);
  return renderRoutes([
    {
      path: ENVIRONMENT_PATH,
      element: (
        <StubContexts environments={{ environments: [defaultEnvironment, shop, old], ...stubs }}>
          <SidebarProvider>
            <EnvironmentPage />
          </SidebarProvider>
        </StubContexts>
      )
    },
    { path: '*', element: <h1>Elsewhere</h1> }
  ]);
};

const button = (name: string) => page.getByRole('button', { name, exact: true });
const field = (name: string) => page.getByRole('textbox', { name });

describe('environment-page', () => {
  it('opens to the variables, which are changed, added and removed', async () => {
    // Arrange
    const save = vi.fn(() => Promise.resolve(shop));
    await show(shop.id, { save });
    const variables = page.getByRole('button', { name: /^Variables/ });
    await expect.element(variables).toHaveTextContent('VariablesJIRA_PROJECT');

    // Act
    await variables.click();
    await button('Add variable').click();
    await field('Name of variable 2').fill('STAGE');
    await field('Value of variable 2').fill('test');
    await button('Remove JIRA_PROJECT').click();
    await expect.element(variables).toHaveTextContent('VariablesSTAGE');
    await button('Save').click();

    // Assert
    expect(save).toHaveBeenCalledExactlyOnceWith(
      { name: 'Shop', description: 'The web shop.', variables: [{ name: 'STAGE', value: 'test', description: '' }] },
      shop.id
    );
  });

  it('says which variable is wrong, and saves nothing', async () => {
    const save = vi.fn(() => Promise.resolve(shop));
    await show(shop.id, { save });

    await page.getByRole('button', { name: /^Variables/ }).click();
    await field('Value of variable 1').fill('ghp_abc');
    await button('Save').click();

    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('JIRA_PROJECT: This looks like a token. Keep secrets out: an agent can print any variable.');
    expect(save).not.toHaveBeenCalled();
  });

  it('archives an environment, and brings one back', async () => {
    const save = vi.fn(() => Promise.resolve(shop));
    await show(shop.id, { save });

    await button('Archive').click();

    expect(save).toHaveBeenCalledExactlyOnceWith({ isArchived: true }, shop.id);
    window.location.hash = `#${pathOfEnvironment(old.id)}`;
    await button('Bring back').click();
    expect(save).toHaveBeenLastCalledWith({ isArchived: false }, old.id);
  });

  it('lets the default environment be described, and not renamed or archived', async () => {
    await show(defaultEnvironment.id);

    await expect.element(field('Description')).toBeVisible();
    expect(field('Name').elements()).toHaveLength(0);
    expect(button('Archive').elements()).toHaveLength(0);
  });

  it('says so when there is no such environment', async () => {
    await show('nobody');

    await expect.element(page.getByRole('heading', { name: 'Environment not found' })).toBeVisible();
    await expect.element(page.getByRole('img', { name: /outline of a box/ })).toBeVisible();
  });
});
