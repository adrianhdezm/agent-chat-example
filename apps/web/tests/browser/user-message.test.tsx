import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page, userEvent } from 'vitest/browser';

import { MAX_MESSAGE_LENGTH } from '@cortex/protocol';

import { MessageList } from '~/components/message-list';
import { type SpokenMessage, noOpenThread } from '~/state/open-thread/open-thread.reducer';

import { type OpenThreadStub, StubContexts } from '../utils/stub-contexts';

/** A message of the user's that the server has, said on a day of another year. */
const question = (content: string): SpokenMessage => ({ id: `id-of-${content}`, role: 'user', content, createdAt: '2025-11-09T12:00:00Z' });
const answer = (lines: number): SpokenMessage => ({
  role: 'assistant',
  content: Array.from({ length: lines }, (_, index) => `Line ${String(index)}`).join('\n\n')
});

function Screen({ entries = [question('First'), answer(1)], ...open }: Partial<OpenThreadStub>) {
  return (
    <div className="flex h-100 flex-col">
      <StubContexts open={{ ...noOpenThread, threadId: 'a', entries, ...open }}>
        <MessageList />
      </StubContexts>
    </div>
  );
}

const rewindButton = page.getByRole('button', { name: 'Rewind to here' });
const editButton = page.getByRole('button', { name: 'Edit message' });
const editor = page.getByRole('textbox', { name: 'Edit message' });

describe('user-message', () => {
  it('says when it was said, and offers to rewind to it, to edit it and to copy it', async () => {
    await render(<Screen />);

    await expect.element(page.getByText('Nov 9, 2025')).toBeInTheDocument();
    await expect.element(rewindButton).toBeEnabled();
    await expect.element(editButton).toBeEnabled();
    // The reply has one too.
    expect(page.getByRole('button', { name: 'Copy message' }).elements()).toHaveLength(2);
  });

  it('offers nothing for a message the server has not said it has', async () => {
    await render(<Screen entries={[{ role: 'user', content: 'First' }]} />);

    await expect.element(page.getByText('First', { exact: false })).toBeVisible();
    expect(page.getByRole('button', { name: /Rewind|Edit|Copy/ }).elements()).toHaveLength(0);
  });

  it('rewinds the thread to it only once that is confirmed', async () => {
    // Arrange
    const rewind = vi.fn();
    await render(<Screen rewind={rewind} />);

    // Act and assert
    await rewindButton.click();
    await expect.element(page.getByRole('alertdialog', { name: 'Rewind to here?' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();
    expect(rewind).not.toHaveBeenCalled();
    await rewindButton.click();
    await page.getByRole('button', { name: 'Rewind', exact: true }).click();

    expect(rewind).toHaveBeenCalledExactlyOnceWith('id-of-First');
  });

  it('is edited in a box that begins with what it says, and sent from there in place of itself, with Enter', async () => {
    // Arrange
    const send = vi.fn();
    await render(<Screen send={send} />);

    // Act
    await editButton.click();
    await expect.element(editor).toHaveFocus();
    await expect.element(editor).toHaveValue('First');
    await editor.fill('  First, corrected ');
    await userEvent.keyboard('{Enter}');

    // Assert
    expect(send).toHaveBeenCalledExactlyOnceWith('First, corrected', { files: [], rewindTo: 'id-of-First' });
    expect(editor.query()).toBeNull();
  });

  it('starts a new line in the box with Shift+Enter, and is sent with Save', async () => {
    const send = vi.fn();
    await render(<Screen send={send} />);
    await editButton.click();

    await editor.fill('one');
    await userEvent.keyboard('{Shift>}{Enter}{/Shift}two');
    await page.getByRole('button', { name: 'Save' }).click();

    expect(send).toHaveBeenCalledExactlyOnceWith('one\ntwo', { files: [], rewindTo: 'id-of-First' });
  });

  it.each([
    ['Escape', () => userEvent.keyboard('{Escape}')],
    ['Cancel', () => page.getByRole('button', { name: 'Cancel' }).click()]
  ])('stays as it was when its edit is given up with %s, and the focus is back on the button that began it', async (_case, giveUp) => {
    const send = vi.fn();
    await render(<Screen send={send} />);
    await editButton.click();
    await editor.fill('Something else');

    await giveUp();

    await expect.element(editButton).toHaveFocus();
    await expect.element(page.getByText('First', { exact: false })).toBeVisible();
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    ['blank', '   '],
    ['too long', 'x'.repeat(MAX_MESSAGE_LENGTH + 1)]
  ])('is not sent %s', async (_case, text) => {
    const send = vi.fn();
    await render(<Screen send={send} />);
    await editButton.click();

    await editor.fill(text);
    await userEvent.keyboard('{Enter}');

    await expect.element(page.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    ['the agent works', { status: 'working' }, 'Not while the agent works: stop it, or wait for it.'],
    ['the server cannot be reached', { isConnected: false }, 'Not while the server cannot be reached.']
  ] as const)('can be neither rewound to nor edited while %s, and says why', async (_case, open, why) => {
    // Arrange
    const rewind = vi.fn();
    await render(<Screen rewind={rewind} {...open} />);

    // Act
    await rewindButton.click({ force: true });
    await editButton.click({ force: true });

    // Assert
    await expect.element(rewindButton).toBeDisabled();
    await expect.element(editButton).toBeDisabled();
    await editButton.hover({ force: true });
    await expect.element(page.getByText(why)).toBeVisible();
    expect(page.getByRole('alertdialog').query()).toBeNull();
    expect(editor.query()).toBeNull();
    expect(rewind).not.toHaveBeenCalled();
  });

  it('stays where it is on the screen when its box opens, and when that closes', async () => {
    // Arrange
    const entries = [question('First'), answer(20), question('Second'), answer(2), question('Third'), answer(20)];
    await render(<Screen entries={entries} />);
    const viewport = () => page.getByRole('region', { name: 'Messages' }).element();
    const settle = async () => {
      let previous = -1;
      await expect
        .poll(
          () => {
            const isStill = viewport().scrollTop === previous;
            previous = viewport().scrollTop;
            return isStill;
          },
          { interval: 150 }
        )
        .toBe(true);
    };
    await settle();
    viewport().dispatchEvent(new WheelEvent('wheel', { bubbles: true }));
    viewport().scrollTop -= 150;
    await settle();
    const second = page.getByText('Second', { exact: false });
    const topOfSecond = () => Math.round(second.element().getBoundingClientRect().top);
    const before = topOfSecond();

    // Act and assert
    await editButton.nth(1).click();
    await expect.element(editor).toHaveValue('Second');
    await settle();
    expect(Math.round(editor.element().getBoundingClientRect().top)).toBeLessThanOrEqual(before);
    expect(Math.round(editor.element().getBoundingClientRect().top)).toBeGreaterThan(before - 30);
    await userEvent.keyboard('{Escape}');
    await settle();
    expect(topOfSecond()).toBe(before);
  });
});
