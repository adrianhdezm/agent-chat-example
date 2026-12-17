import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';

import { EnvironmentPage } from '~/components/environment-page';
import { SidebarProvider } from '~/components/ui/sidebar';
import type { EnvironmentListContextValue } from '~/contexts/environment-list-context';
import { ENVIRONMENT_PATH, pathOfEnvironment } from '~/lib/environment-route';

import { renderRoutes } from '../utils/render-routes';
import { defaultEnvironment, environmentOf, stubApi } from '../utils/stub-api';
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
  afterEach(() => {
    vi.restoreAllMocks();
  });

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
      {
        name: 'Shop',
        description: 'The web shop.',
        variables: [{ name: 'STAGE', value: 'test', description: '' }],
        repositories: [],
        setupScript: '',
        allowedWebsites: []
      },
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

  it('adds a repository once GitHub has it, and then takes a script', async () => {
    // Arrange
    const save = vi.fn(() => Promise.resolve(shop));
    const requests = stubApi();
    await show(shop.id, { save });
    const answer = async (path: string, body: unknown, status?: number) => {
      const find = () => requests.findLast(({ request }) => request === `GET /api${path}`);
      await expect.poll(find).toBeDefined();
      find()?.answer(body, status);
    };
    expect(page.getByRole('button', { name: /^Setup script/ }).elements()).toHaveLength(0);

    // Act and assert
    await field('Repositories').fill('not a repository');
    await button('Add').click();
    await expect.element(page.getByRole('alert')).toHaveTextContent('Write a repository as owner/name, or paste its address on GitHub.');
    await field('Repositories').fill('https://github.com/me/app');
    await userEvent.keyboard('{Enter}');
    await answer('/github/status?host=github.com', { status: 'ready', account: 'me' });
    await answer('/github/repositories/me/app?host=github.com', { fullName: 'me/app', mainBranch: 'main', canPush: false });
    await expect.element(button('Remove me/app')).toBeVisible();
    await expect.element(page.getByText(/You can read me\/app, and not push to it/)).toBeVisible();
    await page.getByRole('button', { name: /^Setup script/ }).click();
    await field('Setup script').fill('cd app\npnpm install');
    expect(save).not.toHaveBeenCalled();
    await button('Save').click();
    expect(save).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ repositories: ['me/app'], setupScript: 'cd app\npnpm install' }),
      shop.id
    );
  });

  it('says what keeps a repository from being added', async () => {
    const requests = stubApi();
    await show(shop.id);

    await field('Repositories').fill('me/app');
    await button('Add').click();
    await expect.poll(() => requests.length).toBe(1);
    requests[0]?.answer({ status: 'logged_out' });

    await expect.element(page.getByRole('alert')).toHaveTextContent('gh has no login for GitHub. Run "gh auth login" in a terminal.');
    expect(requests).toHaveLength(1);
  });

  it('takes a repository from a GitHub Enterprise server, which gh needs a login for', async () => {
    const requests = stubApi();
    await show(shop.id);

    await field('Repositories').fill('https://github.example.com/me/app');
    await button('Add').click();
    await expect.poll(() => requests.length).toBe(1);
    expect(requests[0]?.request).toBe('GET /api/github/status?host=github.example.com');
    requests[0]?.answer({ status: 'logged_out' });
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent(
        'gh has no login for github.example.com. If that is a GitHub Enterprise server, run "gh auth login --hostname github.example.com" in a terminal.'
      );
    await button('Add').click();
    await expect.poll(() => requests.length).toBe(2);
    requests[1]?.answer({ status: 'ready', account: 'me_corp' });
    await expect.poll(() => requests.length).toBe(3);
    requests[2]?.answer({ fullName: 'github.example.com/me/app', mainBranch: 'main', canPush: true });

    await button('Allow github.example.com').click();

    await expect
      .element(page.getByRole('button', { name: /^Network access/ }))
      .toHaveTextContent('Network accessOnly github.example.com, *.github.example.com');
  });

  it('shows why the setup failed, and tries it again', async () => {
    const setUp = vi.fn(() => Promise.resolve());
    const failed = { ...shop, setupStatus: 'failed' as const, setupError: 'The setup script failed.\nno such command' };
    await show(shop.id, { environments: [defaultEnvironment, failed], setUp });

    await expect.element(page.getByText(/no such command/)).toBeVisible();
    await button('Try again').click();

    expect(setUp).toHaveBeenCalledExactlyOnceWith(shop.id);
  });

  it('has no network until websites are added, one by one or a group at once', async () => {
    // Arrange
    const save = vi.fn(() => Promise.resolve(shop));
    await show(shop.id, { save });
    const network = page.getByRole('button', { name: /^Network access/ });
    await expect.element(network).toHaveTextContent('Network accessOff');
    await network.click();

    // Act
    await field('Website').fill('127.0.0.1');
    await userEvent.keyboard('{Enter}');
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('Write a website as example.com, or as *.example.com for all that is under it.');
    await field('Website').fill('https://Docs.example.com/start');
    await userEvent.keyboard('{Enter}');
    await button('npm').click();
    await button('PyPI').click();
    expect(button('npm').elements()).toHaveLength(0);
    await button('Remove pypi.org').click();
    await expect.element(network).toHaveTextContent('Network accessOnly docs.example.com, registry.npmjs.org, files.pythonhosted.org');
    await button('Save').click();

    // Assert
    expect(save).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ allowedWebsites: ['docs.example.com', 'registry.npmjs.org', 'files.pythonhosted.org'] }),
      shop.id
    );
  });

  it('says that agents cannot push while GitHub is not allowed, and allows it', async () => {
    const repositories = [{ fullName: 'me/app', folder: 'app', mainBranch: 'main' }];
    await show(shop.id, { environments: [defaultEnvironment, { ...shop, repositories }] });

    await button('Allow GitHub').click();

    await expect
      .element(page.getByRole('button', { name: /^Network access/ }))
      .toHaveTextContent('Network accessOnly github.com, *.github.com, *.githubusercontent.com');
    expect(button('Allow GitHub').elements()).toHaveLength(0);
  });

  it('archives an environment once that is confirmed, and brings one back without asking', async () => {
    const save = vi.fn(() => Promise.resolve(shop));
    await show(shop.id, { save });

    await button('Archive environment').click();
    await expect.element(page.getByRole('alertdialog', { name: 'Archive Shop?' })).toBeVisible();
    await button('Cancel').click();
    expect(save).not.toHaveBeenCalled();
    await button('Archive environment').click();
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
    expect(button('Archive environment').elements()).toHaveLength(0);
  });

  it('says so when there is no such environment', async () => {
    await show('nobody');

    await expect.element(page.getByRole('heading', { name: 'Environment not found' })).toBeVisible();
    await expect.element(page.getByRole('img', { name: /outline of a box/ })).toBeVisible();
  });
});
