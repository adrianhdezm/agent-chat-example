import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { Toaster } from '~/components/ui/toast';
import { useProjectList, useProjectListActions } from '~/state/project-list/project-list.context';
import { ProjectListProvider } from '~/state/project-list/project-list.provider';

import { projectOf, repositoryOf, stubApi } from '../utils/stub-api';
import { OfflineConnection } from '../utils/stub-contexts';

const webshop = projectOf(1, 'Webshop');
const api = repositoryOf(1, 'api');
const onCreated = vi.fn();

function Screen() {
  const { projects } = useProjectList();
  const { create, rename, remove, connectRepository, disconnectRepository } = useProjectListActions();
  return (
    <>
      <button onClick={() => void create({ name: 'Webshop' }).then(onCreated)}>Create</button>
      <button onClick={() => void rename(webshop.id, 'Shop')}>Rename</button>
      <button onClick={() => void remove(webshop.id)}>Delete</button>
      <button onClick={() => void connectRepository(webshop.id, { from: 'folder', folder: api.folder })}>Connect</button>
      <button onClick={() => void disconnectRepository(webshop.id, api.id)}>Let go</button>
      <p data-testid="repositories">{projects.flatMap(({ repositories }) => repositories.map(({ name }) => name)).join(', ')}</p>
      <p data-testid="names">{projects.map(({ name }) => name).join(', ')}</p>
    </>
  );
}

const Providers = ({ children }: { readonly children: ReactNode }) => (
  <OfflineConnection>
    <ProjectListProvider>{children}</ProjectListProvider>
    <Toaster />
  </OfflineConnection>
);

const shown = () => page.getByTestId('names').element().textContent;
const click = (name: string) => page.getByRole('button', { name }).click();

describe('project-list-provider', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    onCreated.mockClear();
  });

  it('creates, renames and deletes a project, and shows what the server answers each time', async () => {
    // Arrange
    const requests = stubApi();
    await render(<Screen />, { wrapper: Providers });

    // Act and assert
    await click('Create');
    requests[0]?.answer(webshop, 201);
    await expect.poll(shown).toBe('Webshop');
    await click('Rename');
    requests[1]?.answer({ ...webshop, name: 'Shop' });
    await expect.poll(shown).toBe('Shop');
    await click('Delete');
    requests[2]?.answer();
    await expect.poll(shown).toBe('');
    expect(requests.map(({ request }) => request)).toEqual([
      'POST /api/projects',
      `PATCH /api/projects/${webshop.id}`,
      `DELETE /api/projects/${webshop.id}`
    ]);
  });

  it('reads the projects again once a repository is connected, and says in a toast why one could not be let go of', async () => {
    // Arrange
    vi.spyOn(console, 'error').mockReturnValue();
    const requests = stubApi();
    await render(<Screen />, { wrapper: Providers });

    // Act and assert
    await click('Connect');
    requests[0]?.answer(api, 201);
    await expect.poll(() => requests[1]?.request).toBe('GET /api/projects');
    requests[1]?.answer([{ ...webshop, repositories: [api] }]);
    await expect.poll(() => page.getByTestId('repositories').element().textContent).toBe('api');

    await click('Let go');
    requests[2]?.answer({ status: 'error', message: 'Repository not found' }, 404);
    await expect.element(page.getByText('Repository not found').first()).toBeVisible();
    expect(requests.map(({ request }) => request)).toEqual([
      `POST /api/projects/${webshop.id}/repositories`,
      'GET /api/projects',
      `DELETE /api/projects/${webshop.id}/repositories/${api.id}`
    ]);
  });

  it('answers a creation the server refuses with why, for its form to say', async () => {
    vi.spyOn(console, 'error').mockReturnValue();
    const requests = stubApi();
    await render(<Screen />, { wrapper: Providers });

    await click('Create');
    requests[0]?.answer({ status: 'error', message: 'There is already a project named Webshop' }, 409);

    await vi.waitFor(() => {
      expect(onCreated).toHaveBeenCalledExactlyOnceWith({ ok: false, message: 'There is already a project named Webshop' });
    });
  });

  it('says in a toast why a project could not be renamed', async () => {
    vi.spyOn(console, 'error').mockReturnValue();
    const requests = stubApi();
    await render(<Screen />, { wrapper: Providers });

    await click('Rename');
    requests[0]?.answer({ status: 'error', message: 'There is already a project named Shop' }, 409);

    await expect.element(page.getByText('There is already a project named Shop').first()).toBeVisible();
  });
});
