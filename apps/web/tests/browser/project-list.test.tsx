import { type ReactNode, useReducer } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page, userEvent } from 'vitest/browser';

import { ThreadSidebar } from '~/components/thread-sidebar';
import { SidebarProvider, SidebarTrigger } from '~/components/ui/sidebar';
import { Toaster } from '~/components/ui/toast';
import { failed, succeeded } from '~/lib/action-result';
import { emptyProjectList, projectListReducer } from '~/state/project-list/project-list.reducer';

import { pickForRow } from '../utils/row-menu';
import { projectOf, threadOf } from '../utils/stub-api';
import { StubContexts } from '../utils/stub-contexts';

type Stubs = Omit<Parameters<typeof StubContexts>[0], 'children'>;

const webshop = projectOf(1, 'Webshop');
const finance = projectOf(2, 'Finance');
const projects = [finance, webshop];
const plans = { ...threadOf(1, 'Plans'), projectId: webshop.id };
const prices = { ...threadOf(2, 'Prices'), projectId: webshop.id };
const taxes = { ...threadOf(3, 'Taxes'), projectId: finance.id };
const notes = threadOf(4, 'Notes');
const threads = [plans, prices, taxes, notes];

/** The sidebar, whose projects fold as they do in the app. */
function Screen({ projects: stub, children, ...stubs }: Stubs & { readonly children?: ReactNode }) {
  const [state, dispatch] = useReducer(projectListReducer, { ...emptyProjectList, status: 'ready', projects });
  const fold = (projectId: string, isFolded: boolean): void => {
    dispatch({ type: 'folded', projectId, isFolded });
  };
  return (
    <StubContexts threads={{ threads }} projects={{ ...state, fold, ...stub }} {...stubs}>
      <SidebarProvider>
        <ThreadSidebar />
        {children}
      </SidebarProvider>
    </StubContexts>
  );
}

const row = (name: string) => page.getByRole('button', { name, exact: true });
const inProjects = () => page.getByRole('navigation', { name: 'Projects' });
const inThreads = () => page.getByRole('navigation', { name: 'Threads' });

describe('project-list', () => {
  it('shows the threads of each project under it, and only the others under Threads', async () => {
    await render(<Screen />);

    await expect.element(inProjects().getByRole('button', { name: 'Plans', exact: true })).toBeVisible();
    await expect.element(inThreads().getByRole('button', { name: 'Notes', exact: true })).toBeVisible();
    expect(inThreads().getByRole('button', { name: 'Plans', exact: true }).query()).toBeNull();
    expect(inProjects().getByRole('button', { name: 'Notes', exact: true }).query()).toBeNull();
  });

  it('folds the threads of a project away and shows them again, and leaves the other projects', async () => {
    await render(<Screen />);

    await row('Webshop').click();
    await expect.element(row('Plans')).not.toBeInTheDocument();
    await expect.element(row('Webshop')).toHaveAttribute('aria-expanded', 'false');
    await expect.element(row('Taxes')).toBeVisible();

    await row('Webshop').click();
    await expect.element(row('Plans')).toBeVisible();
  });

  it('says on the row of a folded project how many threads it has, and what goes on in them while it is connected', async () => {
    // Arrange
    const show = (isConnected: boolean) => (
      <Screen
        threads={{ threads: [{ ...plans, status: 'finished' }, { ...prices, status: 'working' }, taxes, notes] }}
        open={{ isConnected }}
      />
    );
    const dots = () => [...row('Webshop').element().querySelectorAll('[data-status]')].map((dot) => dot.getAttribute('data-status'));
    const screen = await render(show(true));
    expect(dots()).toEqual([]);

    // Act and assert
    await row('Webshop').click();
    await expect.element(row('Webshop')).toHaveAccessibleDescription('2 threads: an agent is working');
    await expect.element(row('Webshop').getByText('2')).toBeVisible();
    expect(dots()).toEqual(['working']);

    await screen.rerender(show(false));
    await expect.element(row('Webshop')).toHaveAccessibleDescription('2 threads');
    expect(dots()).toEqual([]);

    await row('Webshop').click();
    await expect.element(row('Webshop')).not.toHaveAccessibleDescription();
  });

  it('starts a thread in a project, opens it, and unfolds the project', async () => {
    // Arrange
    const create = vi.fn(() => Promise.resolve(succeeded(plans)));
    const open = vi.fn();
    await render(<Screen threads={{ threads, create }} open={{ open }} />);
    await row('Webshop').click();
    await expect.element(row('Plans')).not.toBeInTheDocument();

    // Act
    await page.getByRole('button', { name: 'New thread in Webshop' }).click();

    // Assert
    await expect.poll(() => open.mock.calls).toEqual([[plans.id]]);
    expect(create.mock.calls).toEqual([[webshop.id]]);
    await expect.element(row('Plans')).toBeVisible();
  });

  it('starts a thread outside any project with New', async () => {
    const create = vi.fn(() => Promise.resolve(failed('Could not create a thread')));
    await render(<Screen threads={{ threads, create }} />);

    await page.getByRole('button', { name: 'New Thread', exact: true }).click();

    expect(create.mock.calls).toEqual([[undefined]]);
  });

  it('shows what a search finds in a folded project, without the projects it finds nothing in, and leaves it folded', async () => {
    // Arrange
    await render(<Screen />);
    const search = page.getByRole('searchbox', { name: 'Search threads' });
    await row('Webshop').click();
    await expect.element(row('Plans')).not.toBeInTheDocument();

    // Act and assert
    await search.fill('pla');
    await expect.element(row('Plans')).toBeVisible();
    expect(row('Prices').query()).toBeNull();
    expect(row('Finance').query()).toBeNull();
    expect(inThreads().query()).toBeNull();

    await search.fill('nothing like it');
    await expect.element(page.getByText('No threads found')).toBeVisible();
    expect(inProjects().query()).toBeNull();

    await search.fill('');
    await expect.element(row('Webshop')).toHaveAttribute('aria-expanded', 'false');
  });

  it.each([
    ['without projects', { projects: [] }, 'No projects yet'],
    ['while they load', { projects: [], status: 'loading' }, 'Loading projects']
  ] as const)('says what an empty list means %s', async (_case, stub, text) => {
    await render(<Screen projects={stub} threads={{ threads: [] }} />);

    await expect.element(page.getByText(text)).toBeInTheDocument();
  });

  it('lists every thread under Threads when the projects cannot be loaded, and offers to try again', async () => {
    const refresh = vi.fn(() => Promise.resolve(succeeded()));
    await render(<Screen projects={{ projects: [], status: 'failed', error: 'Could not load the projects', refresh }} />);

    await expect.element(inThreads().getByRole('button', { name: 'Plans', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Retry' }).click();

    expect(refresh).toHaveBeenCalledOnce();
  });

  it('makes a project with the name it is given, trimmed', async () => {
    const create = vi.fn(() => Promise.resolve(succeeded(webshop)));
    await render(<Screen projects={{ create }} />);

    await page.getByRole('button', { name: 'New project' }).click();
    await page.getByRole('textbox', { name: 'Name' }).fill(' Garden ');
    await userEvent.keyboard('{Enter}');

    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
    expect(create.mock.calls).toEqual([[{ name: 'Garden' }]]);
  });

  it('keeps the dialog open and says why when a project cannot be made', async () => {
    const create = vi.fn(() => Promise.resolve(failed('There is already a project named Webshop')));
    await render(<Screen projects={{ create }} />);
    await page.getByRole('button', { name: 'New project' }).click();
    const dialog = page.getByRole('dialog', { name: 'New project' });

    await dialog.getByRole('button', { name: 'Create' }).click();
    await expect.element(dialog.getByRole('alert')).toHaveTextContent('Give the project a name');
    expect(create).not.toHaveBeenCalled();

    await dialog.getByRole('textbox', { name: 'Name' }).fill('Webshop');
    await dialog.getByRole('button', { name: 'Create' }).click();
    await expect.element(dialog.getByRole('alert')).toHaveTextContent('There is already a project named Webshop');
  });

  it('renames a project in its row, and leaves the focus on the row', async () => {
    const rename = vi.fn(() => Promise.resolve(succeeded()));
    await render(<Screen projects={{ rename }} />);

    await pickForRow('Webshop', 'Rename');
    await expect.element(page.getByRole('textbox', { name: 'Rename Webshop' })).toHaveFocus();
    await userEvent.keyboard('Shop{Enter}');

    expect(rename.mock.calls).toEqual([[webshop.id, 'Shop']]);
    await expect.element(row('Webshop')).toHaveFocus();
  });

  it('says in a toast why a project could not be renamed in its row', async () => {
    const rename = vi.fn(() => Promise.resolve(failed('There is already a project named Shop')));
    await render(
      <Screen projects={{ rename }}>
        <Toaster />
      </Screen>
    );

    await pickForRow('Webshop', 'Rename');
    await userEvent.keyboard('Shop{Enter}');

    await expect.element(page.getByText('There is already a project named Shop').first()).toBeVisible();
  });

  it.each([
    ['closes its threads once it is deleted', true, [[plans.id], [prices.id]]],
    ['holds on to its threads when deleting it fails', false, []]
  ])('says how many threads go with a project, and %s', async (_case, isDeleted, closed) => {
    // Arrange
    const close = vi.fn();
    const remove = vi.fn(() => Promise.resolve(isDeleted ? succeeded() : failed('Could not delete the project')));
    await render(<Screen projects={{ remove }} open={{ close, threadId: plans.id }} />);

    // Act
    await pickForRow('Webshop', 'Delete');
    const dialog = page.getByRole('alertdialog', { name: 'Delete this project?' });
    await expect.element(dialog).toHaveAccessibleDescription(/“Webshop” and its 2 threads/);
    expect(remove).not.toHaveBeenCalled();
    await dialog.getByRole('button', { name: 'Delete' }).click();

    // Assert
    await expect.poll(() => remove.mock.calls).toEqual([[webshop.id]]);
    await expect.element(dialog).not.toBeInTheDocument();
    expect(close.mock.calls).toEqual(closed);
  });

  it('leaves the focus of the last thread deleted from a project on the project', async () => {
    const remove = vi.fn(() => Promise.resolve(succeeded()));
    const screen = await render(<Screen threads={{ threads, remove }} />);

    await pickForRow('Taxes', 'Delete');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
    await expect.poll(() => remove.mock.calls).toEqual([[taxes.id]]);
    await screen.rerender(<Screen threads={{ threads: [plans, prices, notes], remove }} />);

    await expect.element(row('Finance')).toHaveFocus();
  });

  it('shows the buttons of the row the pointer is on, and not those of the threads under it', async () => {
    await render(<Screen />);
    const opacityOf = (name: string) => getComputedStyle(page.getByRole('button', { name }).element()).opacity;

    await row('Webshop').hover();

    await expect.poll(() => opacityOf('New thread in Webshop')).toBe('1');
    expect(opacityOf('Actions for Plans')).toBe('0');
  });

  describe('on a phone', () => {
    beforeEach(() => page.viewport(390, 800));
    afterEach(() => page.viewport(1280, 720));

    it('leaves a project folded when the sidebar is closed and opened again', async () => {
      await render(
        <Screen>
          <SidebarTrigger />
        </Screen>
      );
      await page.getByRole('button', { name: 'Toggle Sidebar' }).click();
      await row('Webshop').click();
      await expect.element(row('Plans')).not.toBeInTheDocument();

      await userEvent.keyboard('{Escape}');
      await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
      await page.getByRole('button', { name: 'Toggle Sidebar' }).click();

      await expect.element(row('Webshop')).toHaveAttribute('aria-expanded', 'false');
    });
  });
});
