import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';

import { EnvironmentsPage } from '~/components/environments-page';
import { SidebarProvider } from '~/components/ui/sidebar';
import type { EnvironmentListContextValue } from '~/contexts/environment-list-context';

import { renderRoutes } from '../utils/render-routes';
import { defaultEnvironment, environmentOf } from '../utils/stub-api';
import { StubContexts } from '../utils/stub-contexts';

const variable = { name: 'JIRA_PROJECT', value: 'ABC', description: '' };
const old = { ...environmentOf(2, 'Attic'), isArchived: true };
const app = { fullName: 'me/app', folder: 'app', mainBranch: 'main' };
const shop = {
  ...environmentOf(3, 'Shop'),
  description: 'The web shop.',
  variables: [variable],
  repositories: [app, app],
  setupStatus: 'failed' as const
};

const show = (environments: Partial<EnvironmentListContextValue> = {}) =>
  renderRoutes([
    {
      path: '*',
      element: (
        <StubContexts environments={{ environments: [defaultEnvironment, old, shop], ...environments }}>
          <SidebarProvider>
            <EnvironmentsPage />
          </SidebarProvider>
        </StubContexts>
      )
    }
  ]);

const button = (name: string) => page.getByRole('button', { name, exact: true });
const field = (name: string) => page.getByRole('textbox', { name });

describe('environments-page', () => {
  it('shows each environment on a card that leads to its page, those that are archived last', async () => {
    await show();

    const cards = page.getByRole('list', { name: 'Environments' }).getByRole('listitem');
    await expect
      .poll(() => cards.elements().map(({ textContent }) => textContent))
      .toEqual([
        'DefaultdefaultBuilt inNo description.',
        'Shopshop, 2 repositories, 1 variableSetup failedThe web shop.',
        'AtticatticArchivedNo description.'
      ]);
    await page.getByRole('link', { name: 'Shop' }).click();

    await expect.poll(() => window.location.hash).toBe(`#/environments/${shop.id}`);
  });

  it('makes an environment in a dialog, and goes to its page for the rest', async () => {
    const save = vi.fn(() => Promise.resolve(shop));
    await show({ save });

    await button('New environment').click();
    await expect.element(field('Name')).toHaveFocus();
    await field('Name').fill(' Shop ');
    await field('Description').fill('The web shop.');
    await button('Create').click();

    await expect.poll(() => window.location.hash).toBe(`#/environments/${shop.id}`);
    expect(save).toHaveBeenCalledExactlyOnceWith(
      { name: 'Shop', description: 'The web shop.', variables: [], repositories: [], setupScript: '', allowedWebsites: [] },
      undefined
    );
  });

  it('stays in the dialog with why when the server refuses', async () => {
    await show({ save: () => Promise.resolve('There is already a folder shop in the workspace') });

    await button('New environment').click();
    await field('Name').fill('Shop');
    await button('Create').click();

    await expect.element(page.getByRole('alert')).toHaveTextContent('There is already a folder shop in the workspace');
    await expect.element(field('Name')).toHaveValue('Shop');
  });
});
