import { type ReactNode, useEffect, useReducer } from 'react';
import { Outlet } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';

import type { Project } from '@cortex/protocol';

import { ThreadSidebar } from '~/components/thread-sidebar';
import { Toaster } from '~/components/ui/toast';
import { ProjectLayout } from '~/layouts/project.layout';
import { type ActionResult, failed, succeeded } from '~/lib/action-result';
import { ProjectUsagePage } from '~/pages/project-usage.page';
import { ProjectPage } from '~/pages/project.page';
import { PROJECT_PATH, PROJECT_USAGE_PATH, pathOfProject, pathOfProjectUsage } from '~/paths';

import { PageFrame } from '../utils/page-frame';
import { renderRoutes } from '../utils/render-routes';
import { pickForRow } from '../utils/row-menu';
import { projectOf, repositoryOf, threadOf } from '../utils/stub-api';
import { StubContexts } from '../utils/stub-contexts';

type Stubs = Omit<Parameters<typeof StubContexts>[0], 'children'>;

const webshop = { ...projectOf(1, 'Webshop'), repositories: [repositoryOf(1, 'api')] };
const usage = { inputTokens: 95_000, cachedInputTokens: 90_000, cacheWriteInputTokens: 3000, outputTokens: 5000 };
const plans = { ...threadOf(1, 'Plans'), projectId: webshop.id, usage };
const prices = { ...threadOf(2, 'Prices'), projectId: webshop.id };
const elsewhere = { ...threadOf(3, 'Elsewhere'), usage };
const threads = [plans, prices, elsewhere];

/** The projects, as the server tells of them. */
let tell: (projects: readonly Project[]) => void;

/** What the app has around the page, with its sidebar when the test asks for it. */
function Screen({ projects: stub, sidebar, ...stubs }: Stubs & { readonly sidebar?: ReactNode }) {
  const [projects, setProjects] = useReducer((_projects: readonly Project[], next: readonly Project[]) => next, [webshop]);
  useEffect(() => {
    tell = setProjects;
  }, []);
  return (
    <StubContexts projects={{ projects, ...stub }} threads={{ threads }} {...stubs}>
      <PageFrame>
        {sidebar}
        <Outlet />
      </PageFrame>
    </StubContexts>
  );
}

const show = (path: string, stubs: Parameters<typeof Screen>[0] = {}) => {
  window.history.replaceState(null, '', `#${path}`);
  return renderRoutes([
    {
      element: <Screen {...stubs} />,
      children: [
        { path: '/', element: <h1>The start</h1> },
        {
          element: <ProjectLayout />,
          children: [
            { path: PROJECT_PATH, element: <ProjectPage /> },
            { path: PROJECT_USAGE_PATH, element: <ProjectUsagePage /> }
          ]
        }
      ]
    }
  ]);
};

const generalPath = pathOfProject(webshop.id);
const usagePath = pathOfProjectUsage(webshop.id);
const name = () => page.getByRole('textbox', { name: 'Name' });
/** What a list of names and values says for a name. */
const valueOf = (term: string) =>
  page
    .getByRole('term')
    .filter({ hasText: new RegExp(`^${term}$`) })
    .element().nextElementSibling?.textContent;

describe('project-page', () => {
  it('is opened from the menu of the project, on what is general, and leads to its usage', async () => {
    await show('/', { sidebar: <ThreadSidebar /> });

    await pickForRow('Webshop', 'Open project');
    await expect.element(name()).toHaveValue('Webshop');
    await expect.element(page.getByRole('navigation', { name: 'Breadcrumb' })).toHaveTextContent('Projects / Webshop');
    await expect.element(page.getByRole('link', { name: 'General' })).toHaveAttribute('aria-current', 'page');
    await page.getByRole('link', { name: 'Usage' }).click();

    await expect.element(page.getByRole('heading', { name: 'Breakdown' })).toBeVisible();
    await expect.element(page.getByRole('heading', { name: 'Webshop', level: 1 })).toBeVisible();
  });

  it('renames the project, trimmed, and says why when it cannot', async () => {
    const rename = vi.fn(() => Promise.resolve(failed('There is already a project named Shop')));
    await show(generalPath, { projects: { rename } });

    await name().fill(' Shop ');
    await page.getByRole('button', { name: 'Save' }).click();

    await expect.element(page.getByRole('alert')).toHaveTextContent('There is already a project named Shop');
    expect(rename.mock.calls).toEqual([[webshop.id, 'Shop']]);
  });

  it('does not save a project without a name', async () => {
    const rename = vi.fn(() => Promise.resolve(succeeded()));
    await show(generalPath, { projects: { rename } });

    await name().fill(' ');
    await page.getByRole('button', { name: 'Save' }).click();

    await expect.element(page.getByRole('alert')).toHaveTextContent('Give the project a name');
    expect(rename).not.toHaveBeenCalled();
  });

  it('asks before a name that is not saved is left for the usage, and says in a toast why it could not be saved after', async () => {
    // Arrange
    let refuse: (result: ActionResult) => void = () => undefined;
    const rename = vi.fn(() => new Promise<ActionResult>((resolve) => (refuse = resolve)));
    await show(generalPath, { projects: { rename }, sidebar: <Toaster /> });
    await name().fill('Shop');
    await page.getByRole('button', { name: 'Save' }).click();

    // Act
    await page.getByRole('link', { name: 'Usage' }).click();
    await page.getByRole('alertdialog', { name: 'Leave without saving?' }).getByRole('button', { name: 'Leave' }).click();
    await expect.element(page.getByRole('heading', { name: 'Breakdown' })).toBeVisible();
    refuse(failed('There is already a project named Shop'));

    // Assert
    await expect.element(page.getByText('There is already a project named Shop').first()).toBeVisible();
  });

  it('shows its repositories, and offers to connect another', async () => {
    await show(generalPath);

    await expect.element(page.getByRole('list', { name: 'Repositories' }).getByText('acme/api')).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Connect a repository' })).toBeVisible();
  });

  it('deletes the project once that is confirmed, and leads to the start when it is gone', async () => {
    const remove = vi.fn(() => Promise.resolve(succeeded()));
    await show(generalPath, { projects: { remove } });

    await page.getByRole('button', { name: 'Delete project' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Delete this project?' });
    await expect.element(dialog).toHaveAccessibleDescription(/“Webshop” and its 2 threads/);
    await dialog.getByRole('button', { name: 'Delete' }).click();
    await expect.poll(() => remove.mock.calls).toEqual([[webshop.id]]);
    tell([]);

    await expect.element(page.getByRole('heading', { name: 'The start' })).toBeVisible();
  });

  it('shows what the threads of the project used, and not the others', async () => {
    await show(usagePath);

    await expect.element(page.getByRole('heading', { name: 'Top threads' })).toBeVisible();
    const shown = ['Threads', 'Total tokens', 'Cache hit', 'Input', 'Output', 'Cache write', 'Cache read'].map(valueOf);
    expect(shown).toEqual(['2', '100K', '95%', '2K', '5K', '3K', '90K']);
    await expect.element(page.getByRole('listitem').filter({ hasText: 'Plans' })).toHaveTextContent('Plans100K100%');
    await expect.element(page.getByRole('link', { name: 'Plans' })).toHaveAttribute('href', `#/threads/${plans.id}`);
    expect(page.getByRole('link', { name: 'Prices' }).query()).toBeNull();
    expect(page.getByRole('link', { name: 'Elsewhere' }).query()).toBeNull();
  });

  it.each([
    ['that nothing was used yet', { threads: [prices] }, 'No tokens used yet. They are counted as each turn of an agent ends.'],
    ['that the usage loads', { threads: [], status: 'loading' }, 'Loading the usage'],
    ['why the usage cannot be read', { threads: [], status: 'failed', error: 'Could not load the threads' }, 'Could not load the threads']
  ] as const)('says %s', async (_case, stub, text) => {
    await show(usagePath, { threads: stub });

    await expect.element(page.getByText(text)).toBeInTheDocument();
    expect(page.getByRole('heading', { name: 'Breakdown' }).query()).toBeNull();
  });

  it.each([
    ['that the project loads', { status: 'loading' }, 'Loading the project'],
    ['why it cannot be read', { status: 'failed', error: 'Could not load the projects' }, 'Could not load the projects'],
    ['that there is no such project', { status: 'ready' }, 'Project not found']
  ] as const)('says %s', async (_case, stub, text) => {
    await show(generalPath, { projects: { projects: [], ...stub } });

    await expect.element(page.getByText(text)).toBeInTheDocument();
  });
});
