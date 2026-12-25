import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import type { Licenses } from '@cortex/protocol';

import { AboutPage } from '~/pages/about.page';

import { PageFrame } from '../utils/page-frame';
import { type PendingRequest, stubApi } from '../utils/stub-api';

const licenses: Licenses = {
  cortex: 'MIT License of Cortex',
  packages: [
    { name: 'claude-sdk', version: '0.3.0', license: null, text: 'All rights reserved.', isDirect: true },
    { name: 'react', version: '19.3.1', license: 'MIT', text: 'Copyright of React', isDirect: true },
    { name: 'tslib', version: '2.9.1', license: '0BSD', text: null, isDirect: false }
  ]
};

let requests: readonly PendingRequest[];

const show = () =>
  render(
    <PageFrame>
      <AboutPage />
    </PageFrame>
  );

const answer = async (body?: unknown, status?: number): Promise<void> => {
  await expect.poll(() => requests.length).toBeGreaterThan(0);
  requests.at(-1)?.answer(body, status);
};

const row = (name: RegExp) => page.getByRole('button', { name });
const packages = page.getByRole('list', { name: 'Open source licenses' }).getByRole('listitem');

describe('about-page', () => {
  beforeEach(() => {
    requests = stubApi();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows the license of Cortex and that of each package, whose text opens', async () => {
    await show();
    await expect.element(page.getByRole('status')).toHaveTextContent('Loading licenses');
    await answer(licenses);

    await expect.element(packages).toHaveLength(2);
    await row(/^Cortex/).click();
    await row(/^react/).click();

    await expect.element(page.getByText('MIT License of Cortex')).toBeVisible();
    await expect.element(page.getByText('Copyright of React')).toBeVisible();
  });

  it('says when a package has terms of its own, or comes without a text', async () => {
    await show();
    await answer(licenses);

    await expect.element(row(/^claude-sdk/)).toMatchTextContent(/Own terms/);
    await row(/^1 package that these use/).click();
    await row(/^tslib/).click();

    await expect.element(page.getByText(/^This package comes without a copy/)).toBeVisible();
  });

  it('finds packages by name and by license, and says when there are none', async () => {
    await show();
    await answer(licenses);
    const search = page.getByRole('searchbox', { name: 'Search packages or licenses' });

    await search.fill('mit');
    await expect.element(packages).toHaveLength(1);
    await expect.element(packages).toMatchTextContent(/react/);
    await search.fill('0bsd');
    await expect.element(packages).toMatchTextContent(/tslib/);
    await search.fill('nothing');

    await expect.element(page.getByText('No package or license matches.')).toBeVisible();
  });

  it('says that the licenses could not be read, and reads them again', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined);
    await show();
    await answer({}, 500);

    await page.getByRole('button', { name: 'Retry' }).click();
    await expect.poll(() => requests.length).toBe(2);
    await answer(licenses);

    await expect.element(packages).toHaveLength(2);
  });
});
