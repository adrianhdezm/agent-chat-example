import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page, userEvent } from 'vitest/browser';

import { ThreadPage } from '~/pages/thread.page';

import { PageFrame } from '../utils/page-frame';
import { changedFileOf, repositoryDiffOf } from '../utils/stub-api';
import { StubContexts, type ThreadChangesStub } from '../utils/stub-contexts';

function Screen(changes: Partial<ThreadChangesStub>) {
  return (
    <StubContexts open={{ threadId: 'a' }} changes={{ threadId: 'a', status: 'ready', ...changes }}>
      <PageFrame>
        <ThreadPage />
      </PageFrame>
    </StubContexts>
  );
}

const diffs = [
  repositoryDiffOf('api', [changedFileOf('src/a.ts'), changedFileOf('b.ts', { previousPath: 'old.ts', change: 'renamed' })]),
  repositoryDiffOf('web', [changedFileOf('logo.png', { additions: 0, deletions: 0, hunks: null, size: { before: 2000, after: 3000 } })]),
  repositoryDiffOf('docs', [])
];
const button = page.getByRole('button', { name: '3 files Lines added: 2 Lines removed: 2' });
const panel = page.getByRole('complementary', { name: 'Changes' });

describe('changes-panel', () => {
  it('is opened with a button that is there once something changed', async () => {
    const show = vi.fn();
    const screen = await render(<Screen show={show} />);
    await expect.element(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Changes' })).not.toBeInTheDocument();

    await screen.rerender(<Screen diffs={diffs} show={show} />);
    await button.click();

    expect(show).toHaveBeenCalledOnce();
  });

  it('shows the files of each repository that has any, with their lines, which can be folded away', async () => {
    // Act
    await render(<Screen diffs={diffs} isShown />);

    // Assert
    const api = panel.getByRole('region', { name: 'api' });
    await expect.element(api.getByText('new line').first()).toBeVisible();
    await expect.element(api.getByRole('button', { name: /^old.ts → b.ts Renamed/ })).toBeVisible();
    await expect.element(panel.getByRole('region', { name: 'web' })).toMatchTextContent(/2.0 KB → 3.0 KB/);
    await expect.element(panel.getByRole('region', { name: 'docs' })).not.toBeInTheDocument();
    await api.getByRole('button', { name: /^src/ }).click();
    await expect.element(api.getByRole('button', { name: /^src/ })).toHaveAttribute('aria-expanded', 'false');
  });

  it('shows the commits, and whether anything is not committed yet, also when no file is changed after all', async () => {
    const commits = [
      { id: 'b2c3d4e5f6a7', subject: 'Second' },
      { id: 'a1b2c3d4e5f6', subject: 'First' }
    ];
    const screen = await render(<Screen diffs={[repositoryDiffOf('api', [changedFileOf('a.ts')], { commits })]} isShown />);
    const listed = panel.getByRole('list', { name: 'Commits' }).getByRole('listitem');
    await expect.element(listed.first()).toHaveTextContent('b2c3d4eSecond');
    await expect.element(panel).toMatchTextContent(/1 file not committed yet/);

    await screen.rerender(<Screen diffs={[repositoryDiffOf('api', [], { commits })]} isShown />);

    await expect.element(panel).toMatchTextContent(/Everything is committed/);
    await expect.element(page.getByRole('button', { name: 'Changes', exact: true })).toBeVisible();
  });

  it('shows what an agent wrote as text, in a line and in a name', async () => {
    const markup = '<img src=x onerror="document.title=1">';
    const file = changedFileOf(`${markup}\n@@ -1 +1 @@.html`, { hunks: `@@ -0,0 +1 @@\n+${markup}\n` });

    await render(<Screen diffs={[repositoryDiffOf('api', [file])]} isShown />);

    await expect.element(panel.getByRole('button', { name: /^<img src=x/ })).toBeVisible();
    await expect.element(panel.getByText(markup).last()).toBeVisible();
    expect(panel.element().querySelector('img')).toBeNull();
    expect(panel.element().querySelector('diffs-container')?.shadowRoot?.querySelector('img')).toBeNull();
  });

  it('says what could not be read, of one repository and of all', async () => {
    const refresh = vi.fn(() => Promise.resolve({ ok: true, value: undefined } as const));
    const unread = repositoryDiffOf('api', [], { error: 'Its folder is gone' });
    const screen = await render(<Screen diffs={[unread]} isShown />);
    await expect.element(panel).toMatchTextContent(/Could not read the changes: Its folder is gone/);

    await screen.rerender(<Screen status="failed" isShown refresh={refresh} />);
    await panel.getByRole('button', { name: 'Retry' }).click();

    expect(refresh).toHaveBeenCalledOnce();
  });

  it('says that there are more files than it lists, and that there are none', async () => {
    const screen = await render(<Screen diffs={[repositoryDiffOf('api', [changedFileOf('a.ts')], { fileCount: 1201 })]} isShown />);
    await expect.element(panel).toMatchTextContent(/And 1,200 files more/);

    await screen.rerender(<Screen isShown />);

    await expect.element(panel).toMatchTextContent(/No changes/);
  });

  it('gives the focus back to its button as it is closed', async () => {
    const hide = vi.fn();
    const screen = await render(<Screen diffs={diffs} hide={hide} />);
    button.element().focus();
    await screen.rerender(<Screen diffs={diffs} hide={hide} isShown />);
    await panel.getByRole('button', { name: 'Close the changes' }).click();
    expect(hide).toHaveBeenCalledOnce();

    await screen.rerender(<Screen diffs={diffs} hide={hide} />);

    await expect.element(button).toHaveFocus();
  });

  it('is over the whole screen on a phone, until Escape', async () => {
    await page.viewport(390, 800);
    const hide = vi.fn();
    await render(<Screen diffs={diffs} hide={hide} isShown />);
    const sheet = page.getByRole('dialog', { name: 'Changes' });
    await expect.element(sheet).toBeVisible();
    await vi.waitFor(() => {
      expect(sheet.element().getBoundingClientRect().width).toBe(390);
    });

    await userEvent.keyboard('{Escape}');

    expect(hide).toHaveBeenCalledOnce();
    await page.viewport(1280, 720);
  });
});
