import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import type { Repository } from '@cortex/protocol';

import { OpenInVsCodeButton } from '~/components/open-in-vs-code-button';

import { projectOf, repositoryOf, threadOf } from '../utils/stub-api';
import { StubContexts } from '../utils/stub-contexts';

const shop = projectOf(1, 'Webshop');
const thread = { ...threadOf(1, 'A thread'), projectId: shop.id };

function Screen({ repositories, projectId = shop.id }: { readonly repositories: Repository[]; readonly projectId?: string | null }) {
  return (
    <StubContexts
      open={{ threadId: thread.id }}
      threads={{ threads: [{ ...thread, projectId }] }}
      projects={{ projects: [{ ...shop, repositories }] }}
    >
      <OpenInVsCodeButton />
      <p>Shown</p>
    </StubContexts>
  );
}

const api = repositoryOf(1, 'api');
const web = repositoryOf(2, 'web');

describe('open-in-vs-code-button', () => {
  it('leads to the folder of the one repository that is ready', async () => {
    await render(<Screen repositories={[api, repositoryOf(2, 'web', { status: 'cloning' })]} />);

    await expect
      .element(page.getByRole('link', { name: 'Open in VS Code' }))
      .toHaveAttribute('href', 'vscode://file/home/me/code/api/?windowId=_blank');
  });

  it('shows the whole folder in its hint, however long', async () => {
    // Arrange
    const folder = `/Users/someone/${'averylongfolder/'.repeat(8)}api`;
    await render(<Screen repositories={[repositoryOf(1, 'api', { folder })]} />);

    // Act
    await page.getByRole('link', { name: 'Open in VS Code' }).hover();

    // Assert
    const path = page.getByText(folder);
    await expect.element(path).toBeVisible();
    const { scrollWidth, clientWidth } = path.element().parentElement ?? path.element();
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  });

  it('asks which one when there are several that are ready', async () => {
    // Arrange
    await render(<Screen repositories={[api, web, repositoryOf(3, 'docs', { status: 'cloning' })]} />);

    // Act
    await page.getByRole('button', { name: 'Open in VS Code' }).click();

    // Assert
    await expect.element(page.getByRole('menuitem')).toHaveLength(2);
    await expect
      .element(page.getByRole('menuitem', { name: 'web' }))
      .toHaveAttribute('href', 'vscode://file/home/me/code/web/?windowId=_blank');
  });

  it.each([
    ['its project has no repository', { repositories: [] }],
    ['none is ready', { repositories: [repositoryOf(1, 'api', { status: 'failed', error: 'No access' })] }],
    ['the thread is in no project', { repositories: [api], projectId: null }]
  ])('is not there when %s', async (_case, props) => {
    await render(<Screen {...props} />);

    await expect.element(page.getByText('Shown')).toBeVisible();
    expect(page.getByLabelText('Open in VS Code').query()).toBeNull();
  });
});
