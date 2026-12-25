import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page, userEvent } from 'vitest/browser';

import { ThreadPage } from '~/pages/thread.page';

import { PageFrame } from '../utils/page-frame';
import { changedFileOf, repositoryDiffOf } from '../utils/stub-api';
import { type OpenThreadStub, StubContexts } from '../utils/stub-contexts';

const HUNKS = '@@ -1,2 +1,3 @@\n-old line\n+new line\n+another\n kept\n';

function Screen({ hunks = HUNKS, ...open }: Partial<OpenThreadStub> & { hunks?: string }) {
  const diffs = [repositoryDiffOf('api', [changedFileOf('a.ts', { hunks })])];
  return (
    <StubContexts open={{ threadId: 'a', ...open }} changes={{ threadId: 'a', status: 'ready', isShown: true, diffs }}>
      <PageFrame>
        <ThreadPage />
      </PageFrame>
    </StubContexts>
  );
}

const panel = page.getByRole('complementary', { name: 'Changes' });
const bar = panel.getByRole('region', { name: 'Comments' });

/** The number of a line, in the file as it is by now unless `type` says otherwise: they are drawn in a shadow root. */
async function numberOf(line: number, type = 'change-addition'): Promise<Element> {
  const find = () =>
    panel
      .element()
      .querySelector('diffs-container')
      ?.shadowRoot?.querySelector(`[data-column-number="${String(line)}"][data-line-type="${type}"]`);
  // What draws the diff is imported with the first one, which can take a while.
  await expect.poll(find, { timeout: 10_000 }).toBeTruthy();
  const number = find();
  if (!number) {
    throw new Error(`Line ${String(line)} is not in the diff`);
  }
  return number;
}

async function comment(line: number, text: string, type?: string): Promise<void> {
  await userEvent.click(await numberOf(line, type));
  await panel.getByRole('textbox', { name: /^Comment on / }).fill(text);
  await userEvent.keyboard('{Enter}');
}

describe('line-comments', () => {
  it('sends what was said of the lines as one message, and lets go of it', async () => {
    // Arrange
    const sendAside = vi.fn();
    await render(<Screen sendAside={sendAside} />);

    // Act
    await comment(1, 'Why this?');
    await comment(1, 'It was fine', 'change-deletion');
    await expect.element(bar.getByRole('listitem')).toHaveLength(2);
    await bar.getByRole('button', { name: 'Send 2 comments' }).click();

    // Assert
    expect(sendAside).toHaveBeenCalledExactlyOnceWith(
      [
        'Comments on your changes:',
        'api/a.ts, line 1:\n> +new line\n\nWhy this?',
        'api/a.ts, line 1 before the change:\n> -old line\n\nIt was fine'
      ].join('\n\n')
    );
    await expect.element(bar).not.toBeInTheDocument();
  });

  it('takes the lines the pointer is dragged over', async () => {
    await render(<Screen />);

    await userEvent.dragAndDrop(await numberOf(2), await numberOf(1));

    await expect.element(panel.getByRole('textbox', { name: 'Comment on lines 1 to 2' })).toHaveFocus();
  });

  it('leaves a comment with Escape, and takes one back', async () => {
    // Arrange
    await render(<Screen />);

    // Act and assert
    await userEvent.click(await numberOf(2));
    await userEvent.keyboard('Never mind{Escape}');
    await expect.element(panel.getByRole('textbox', { name: /^Comment on / })).not.toBeInTheDocument();
    await comment(2, 'Rename it');
    await bar.getByRole('button', { name: 'Remove the comment on a.ts, line 2' }).click();
    await expect.element(bar).not.toBeInTheDocument();
  });

  it('keeps those that are not sent when the thread is left, also once their lines have changed', async () => {
    // Arrange
    const screen = await render(<Screen />);
    await comment(2, 'Rename it');
    await expect.element(panel.getByText('Rename it')).toHaveLength(2);

    // Act
    await screen.rerender(<Screen threadId="b" />);
    await expect.element(bar).not.toBeInTheDocument();
    await screen.rerender(<Screen hunks={'@@ -1 +1,2 @@\n kept\n+something else\n'} />);

    // Assert
    await expect.element(bar.getByText('Rename it')).toBeVisible();
    await expect.element(panel.getByText('Rename it')).toHaveLength(1);
  });

  it('sends nothing while the agent cannot be reached', async () => {
    const screen = await render(<Screen />);
    await comment(1, 'Why this?');
    const button = bar.getByRole('button', { name: 'Send comment' });
    await expect.element(button).toBeEnabled();

    await screen.rerender(<Screen isConnected={false} />);

    await expect.element(button).toBeDisabled();
  });

  it('has one that is being written go to the bar once its lines are gone, and takes others after', async () => {
    // Arrange
    const screen = await render(<Screen />);
    await userEvent.click(await numberOf(2));
    const field = panel.getByRole('textbox', { name: /^Comment on / });
    await field.fill('Rename it');

    // Act
    await screen.rerender(<Screen hunks={'@@ -1 +1,2 @@\n kept\n+something else\n'} />);

    // Assert
    await expect.element(bar.getByRole('textbox', { name: 'Comment on line 2' })).toHaveValue('Rename it');
    await userEvent.click(await numberOf(2));
    await expect.element(bar).not.toBeInTheDocument();
    await expect.element(field).toHaveFocus();
    await expect.element(field).toHaveValue('Rename it');
  });

  it('keeps what is being written when another comment on the file is taken back', async () => {
    await render(<Screen />);
    await comment(1, 'Why this?');
    await userEvent.click(await numberOf(2));
    const field = panel.getByRole('textbox', { name: 'Comment on line 2' });
    await field.fill('Rename it');

    await bar.getByRole('button', { name: /^Remove the comment/ }).click();

    await expect.element(bar).not.toBeInTheDocument();
    await expect.element(field).toHaveValue('Rename it');
  });

  it('has one that is being written still when the thread is opened again, and leaves the focus where it is', async () => {
    const screen = await render(<Screen />);
    await userEvent.click(await numberOf(2));
    const field = panel.getByRole('textbox', { name: 'Comment on line 2' });
    await field.fill('Rename it');

    await screen.rerender(<Screen threadId="b" />);
    await expect.element(field).not.toBeInTheDocument();
    await screen.rerender(<Screen />);

    await expect.element(field).toHaveValue('Rename it');
    await expect.element(field).not.toHaveFocus();
  });

  it('lets go of the comments that another tab sent', async () => {
    await render(<Screen />);
    await comment(1, 'Why this?');
    await expect.element(bar).toBeVisible();

    localStorage.removeItem('cortex.thread.a.comments');
    window.dispatchEvent(new StorageEvent('storage', { key: 'cortex.thread.a.comments' }));

    await expect.element(bar).not.toBeInTheDocument();
  });

  it('leaves the focus at the changes once a comment is added or left', async () => {
    await render(<Screen />);
    await comment(1, 'Why this?');

    await expect.poll(() => panel.element().contains(document.activeElement)).toBe(true);
  });
});
