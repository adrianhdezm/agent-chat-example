import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, renderHook } from 'vitest-browser-react';
import { page, userEvent } from 'vitest/browser';

import { MAX_FILE_BYTES, MAX_MESSAGE_FILES, type ThreadFile } from '@cortex/protocol';

import { Toaster } from '~/components/ui/toast';
import { useStrayFileDrop } from '~/hooks/use-stray-file-drop';
import { ThreadPage } from '~/pages/thread.page';
import { noOpenThread } from '~/state/open-thread/open-thread.reducer';

import { PageFrame } from '../utils/page-frame';
import { type PendingRequest, stubApi } from '../utils/stub-api';
import { type OpenThreadStub, StubContexts } from '../utils/stub-contexts';

function Screen(open: Partial<OpenThreadStub>) {
  return (
    <StubContexts open={{ ...noOpenThread, threadId: 'a', ...open }}>
      <PageFrame>
        <ThreadPage />
      </PageFrame>
    </StubContexts>
  );
}

/** A file as the server has it, once it is there. */
function storedOf(digit: number, filename: string, contentType = 'text/plain'): ThreadFile {
  return { id: `00000000-0000-4000-8000-0000000000f${digit.toString(16)}`, filename, contentType, size: 5 };
}
const plan = storedOf(1, 'plan.txt');
const photo = storedOf(2, 'photo.png', 'image/png');

const fileOf = (name: string, type = 'text/plain') => new File(['hello'], name, { type });

const box = page.getByRole('textbox', { name: 'Message' });
const sendButton = page.getByRole('button', { name: 'Send' });
const attached = page.getByRole('list', { name: 'Attached files' });

const pick = (...files: File[]) => userEvent.upload(page.getByLabelText('Files to attach'), files);

function transferOf(files: readonly File[]): DataTransfer {
  const transfer = new DataTransfer();
  for (const file of files) {
    transfer.items.add(file);
  }
  return transfer;
}

/** Drops files on the page beside the message box, as a file manager would. */
function drop(...files: File[]): void {
  for (const type of ['dragover', 'drop']) {
    document.body.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transferOf(files) }));
  }
}

describe('thread-files', () => {
  let requests: PendingRequest[];

  /** Answers the last request of that kind, once it was made. */
  const answer = async (request: string, body?: unknown, status?: number): Promise<void> => {
    await expect.poll(() => requests.map((made) => made.request)).toContain(request);
    requests.findLast((made) => made.request === request)?.answer(body, status);
  };
  const upload = async (file: ThreadFile): Promise<void> => {
    await answer(`POST /api/threads/a/files?name=${file.filename}`, file, 201);
  };
  const made = (method: string) => requests.map(({ request }) => request).filter((request) => request.startsWith(method));

  beforeEach(() => {
    requests = stubApi();
  });
  afterEach(async () => {
    await cleanup();
    await page.viewport(1280, 720);
    vi.restoreAllMocks();
  });

  it('uploads the files that are picked at once, and sends them with the message once all are there, in the order they were picked', async () => {
    // Arrange
    const send = vi.fn();
    await render(<Screen send={send} />);

    // Act
    await pick(fileOf('plan.txt'), fileOf('photo.png', 'image/png'));
    await box.fill('Compare them');
    await upload(photo);
    await expect.element(page.getByRole('button', { name: 'Preview photo.png' })).toBeVisible();
    await expect.element(page.getByRole('status').filter({ hasText: 'plan.txt' })).toHaveTextContent('plan.txtUploading…');
    await expect.element(sendButton).toBeDisabled();
    await upload(plan);
    await expect.element(sendButton).toBeEnabled();
    await sendButton.click();

    // Assert
    expect(send).toHaveBeenCalledExactlyOnceWith('Compare them', { files: [plan, photo] });
    await expect.element(attached).not.toBeInTheDocument();
    expect(made('DELETE')).toEqual([]);
  });

  it('sends a file without a word', async () => {
    const send = vi.fn();
    await render(<Screen send={send} />);

    await pick(fileOf('plan.txt'));
    await upload(plan);
    await expect.element(sendButton).toBeEnabled();
    await box.click();
    await userEvent.keyboard('{Enter}');

    expect(send).toHaveBeenCalledExactlyOnceWith('', { files: [plan] });
  });

  it('says how many files a message has, and lists them in a dialog with the first picture large, then the one that is picked', async () => {
    await render(<Screen entries={[{ role: 'user', content: 'Look', files: [plan, photo] }]} />);

    await page.getByRole('button', { name: '2 files' }).click();
    const dialog = page.getByRole('dialog', { name: '2 files' });
    const photoRow = dialog.getByRole('button', { name: 'Preview photo.png' });

    await expect.element(photoRow).toHaveAttribute('aria-current', 'true');
    await expect.element(dialog.getByRole('img', { name: 'photo.png' })).toHaveAttribute('src', `/api/threads/a/files/${photo.id}`);
    await dialog.getByRole('button', { name: 'Preview plan.txt' }).click();
    await expect.element(photoRow).toHaveAttribute('aria-current', 'false');
    await expect.element(dialog.getByRole('region', { name: 'plan.txt' })).toMatchTextContent(/no preview of this file/);
    const downloads = dialog.getByRole('link', { name: 'Download plan.txt' });
    await expect.element(downloads).toHaveAttribute('href', `/api/threads/a/files/${plan.id}`);

    await userEvent.keyboard('{Escape}');
    await expect.element(dialog).not.toBeInTheDocument();
    await page.getByRole('button', { name: '2 files' }).click();
    await expect.element(photoRow).toHaveAttribute('aria-current', 'true');
  });

  it('names a file that is alone on its message, and opens it at once', async () => {
    await render(<Screen entries={[{ role: 'user', content: 'Look', files: [photo] }]} />);

    const preview = page.getByRole('button', { name: 'Preview photo.png' });
    expect(preview.element().textContent).toBe('photo.png');
    await preview.click();

    const large = page.getByRole('dialog', { name: 'photo.png' }).getByRole('img', { name: 'photo.png' });
    await expect.element(large).toBeVisible();
    // Not only up to the middle of the screen, which is where the dialog is held.
    await expect.poll(() => large.element().getBoundingClientRect().width).toBeGreaterThan(window.innerWidth * 0.7);
  });

  it('keeps the files of a message inside the dialog on a phone, with the one that is shown in sight and focused', async () => {
    await page.viewport(360, 640);
    const long = storedOf(3, `${'a-name-that-goes-on-'.repeat(5)}.txt`);
    const files = [plan, long, ...[4, 5, 6, 7, 8].map((digit) => storedOf(digit, `plan-${String(digit)}.txt`)), photo];
    await render(<Screen entries={[{ role: 'user', content: 'Look', files }]} />);

    await page.getByRole('button', { name: '8 files' }).click();
    const dialog = page.getByRole('dialog', { name: '8 files' });
    const photoRow = dialog.getByRole('button', { name: 'Preview photo.png' });

    await expect.element(photoRow).toHaveFocus();
    await expect.element(photoRow).toBeInViewport({ ratio: 0.95 });
    const rightOf = (element: Element) => element.getBoundingClientRect().right;
    expect(rightOf(dialog.getByRole('list').element())).toBeLessThan(rightOf(dialog.element()));
    expect(rightOf(dialog.getByRole('region').element())).toBeLessThan(rightOf(dialog.element()));
  });

  it('has a picture that cannot be shown as any other file', async () => {
    const broken = storedOf(0, 'broken.png', 'image/png');
    await render(
      <Screen
        entries={[
          { role: 'user', content: 'Look', files: [broken] },
          { role: 'user', content: 'And', files: [broken, plan] }
        ]}
      />
    );

    await expect.element(page.getByRole('link', { name: 'Download broken.png' })).toBeVisible();
    await page.getByRole('button', { name: '2 files' }).click();
    await expect.element(page.getByRole('region', { name: 'broken.png' })).toMatchTextContent(/no preview of this file/);
  });

  it('does nothing with a file that is dropped where there is no message box', async () => {
    await renderHook(() => {
      useStrayFileDrop();
    });
    const dropped = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transferOf([fileOf('plan.txt')]) });
    document.body.dispatchEvent(dropped);

    expect(dropped.defaultPrevented).toBe(true);
    expect(requests).toEqual([]);
  });

  it('takes one that is removed out of the thread, and sends the others', async () => {
    // Arrange
    const send = vi.fn();
    await render(<Screen send={send} />);
    await pick(fileOf('plan.txt'), fileOf('photo.png', 'image/png'));
    await upload(plan);
    await upload(photo);

    // Act
    await page.getByRole('button', { name: 'Remove plan.txt' }).click();
    await answer(`DELETE /api/threads/a/files/${plan.id}`);
    await expect.element(sendButton).toBeEnabled();
    await sendButton.click();

    // Assert
    expect(send).toHaveBeenCalledExactlyOnceWith('', { files: [photo] });
  });

  it('says why one failed and holds the message back, until it is tried again', async () => {
    // Arrange
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await render(<Screen />);
    await pick(fileOf('plan.txt'));
    await box.fill('Read it');

    // Act and assert
    await answer('POST /api/threads/a/files?name=plan.txt', { message: 'The thread is gone' }, 404);
    await expect.element(attached.getByRole('alert')).toHaveTextContent('The thread is gone');
    await expect.element(sendButton).toBeDisabled();
    await page.getByRole('button', { name: 'Try plan.txt again' }).click();
    await expect.poll(() => made('POST')).toHaveLength(2);
    await upload(plan);
    await expect.element(sendButton).toBeEnabled();
  });

  it('uploads none that is too large, and says so', async () => {
    await render(<Screen />);

    drop(new File([new Uint8Array(MAX_FILE_BYTES + 1)], 'film.mp4'));

    await expect.element(attached.getByRole('alert')).toHaveTextContent('Larger than 25 MB');
    expect(page.getByRole('button', { name: 'Try film.mp4 again' }).query()).toBeNull();
    await expect.element(sendButton).toBeDisabled();
    expect(requests).toEqual([]);
  });

  it('uploads no more than go with one message, and says how many were left out', async () => {
    await render(
      <>
        <Screen />
        <Toaster />
      </>
    );

    drop(...Array.from({ length: MAX_MESSAGE_FILES + 2 }, (_, index) => fileOf(`${String(index)}.txt`)));

    await expect.element(page.getByText('A message takes 10 files. 2 were left out.').first()).toBeVisible();
    expect(attached.getByRole('listitem').elements()).toHaveLength(MAX_MESSAGE_FILES);
    expect(made('POST')).toHaveLength(MAX_MESSAGE_FILES);
  });

  it('holds back a message that has too many files, as refused ones came back to it, until one is removed', async () => {
    const files = Array.from({ length: MAX_MESSAGE_FILES + 1 }, (_, index) => storedOf(index, `${String(index)}.txt`));
    await render(<Screen refusedMessages={[{ content: '', files, commandId: 'one' }]} />);

    await expect.element(page.getByRole('alert')).toHaveTextContent('Too many files to send. The limit is 10.');
    await expect.element(sendButton).toBeDisabled();
    await page.getByRole('button', { name: 'Remove 0.txt' }).click();
    await expect.element(sendButton).toBeEnabled();
  });

  it('uploads none whose name cannot be kept, and does not offer to try it again', async () => {
    await render(<Screen />);

    drop(fileOf(`${'日'.repeat(100)}.txt`));

    await expect.element(attached.getByRole('alert')).toHaveTextContent('Rename it: too long, or an odd character');
    expect(attached.getByRole('button').elements()).toHaveLength(1);
    expect(requests).toEqual([]);
  });

  it('has the focus go on to the next file as one is removed, then to the one before, and to the text after the last', async () => {
    const files = [storedOf(1, '1.txt'), storedOf(2, '2.txt'), storedOf(3, '3.txt')];
    await render(<Screen refusedMessages={[{ content: '', files, commandId: 'one' }]} />);
    const removeButton = (name: string) => page.getByRole('button', { name: `Remove ${name}` });
    await expect.element(removeButton('2.txt')).toBeVisible();
    removeButton('2.txt').element().focus();

    await userEvent.keyboard('{Enter}');
    await expect.element(removeButton('3.txt')).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect.element(removeButton('1.txt')).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect.element(box).toHaveFocus();
  });

  it('uploads files that are dropped on the messages as those that are picked, with a frame around the whole thread while they are held', async () => {
    // Arrange
    const send = vi.fn();
    await render(<Screen send={send} entries={[{ role: 'user', content: 'Hello', files: [] }]} />);
    const messages = page.getByRole('region', { name: 'Messages' });
    const dispatch = (type: string) =>
      messages
        .element()
        .dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transferOf([fileOf('plan.txt')]) }));

    // Act and assert
    dispatch('dragover');
    const frame = () => document.querySelector('[data-slot=drop-frame]');
    await expect.poll(frame).not.toBeNull();
    const [over, under] = [frame()?.getBoundingClientRect() ?? new DOMRect(), messages.element().getBoundingClientRect()];
    expect(over.top).toBeLessThan(under.top);
    expect(over.bottom).toBeGreaterThan(under.bottom);
    dispatch('drop');
    await expect.element(attached.getByRole('status')).toHaveTextContent('plan.txtUploading…');
    expect(frame()).toBeNull();
    await upload(plan);
    await expect.element(sendButton).toBeEnabled();
    await sendButton.click();
    expect(send).toHaveBeenCalledExactlyOnceWith('', { files: [plan] });
  });

  it('shows two lines of files at most, and scrolls to the last one that is added', async () => {
    // Arrange
    await render(<Screen />);
    const [first, ...more] = Array.from({ length: MAX_MESSAGE_FILES }, (_, index) => fileOf(`${String(index)}.txt`));
    drop(...(first ? [first] : []));
    await expect.element(attached).toBeVisible();
    const oneLine = attached.element().clientHeight;
    const tile = attached.getByRole('listitem').first().element().clientHeight;

    // Act
    drop(...more);

    // Assert
    await expect.element(attached.getByRole('listitem').last()).toBeInViewport();
    const { clientHeight, scrollHeight, scrollTop } = attached.element();
    expect(clientHeight).toBeGreaterThan(oneLine + tile);
    expect(clientHeight).toBeLessThan(oneLine + 1.5 * tile);
    expect(scrollTop + clientHeight).toBe(scrollHeight);
  });

  it('takes a picture that is pasted, but not the one of cells or a document, which are pasted as text', async () => {
    // Arrange
    await render(<Screen />);
    const paste = (transfer: DataTransfer) =>
      box.element().dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: transfer }));
    const cells = transferOf([fileOf('cells.png', 'image/png')]);
    cells.setData('text/plain', 'a\tb');
    cells.setData('text/html', '<table></table>');

    // Act
    paste(cells);
    paste(transferOf([fileOf('photo.png', 'image/png')]));
    await upload(photo);

    // Assert
    await expect.element(page.getByRole('button', { name: 'Preview photo.png' })).toBeVisible();
    expect(made('POST')).toHaveLength(1);
  });

  it('has the files that were not sent back when the thread is opened again, but none that was still on its way', async () => {
    // Arrange
    const send = vi.fn();
    const screen = await render(<Screen send={send} />);
    await pick(fileOf('plan.txt'), fileOf('photo.png', 'image/png'));
    await upload(plan);
    const planLink = page.getByRole('link', { name: 'Download plan.txt' });
    await expect.element(planLink).toBeVisible();

    // Act and assert
    await screen.rerender(<Screen send={send} threadId="b" />);
    await expect.element(attached).not.toBeInTheDocument();
    await screen.rerender(<Screen send={send} />);
    await expect.element(planLink).toBeVisible();
    expect(attached.getByRole('listitem').elements()).toHaveLength(1);
    await sendButton.click();
    expect(send).toHaveBeenCalledExactlyOnceWith('', { files: [plan] });
    expect(made('DELETE')).toEqual([]);

    await screen.unmount();
    await render(<Screen />);
    await expect.element(attached).not.toBeInTheDocument();
  });

  it('gives back the files of a message the server refuses', async () => {
    const screen = await render(<Screen />);

    await screen.rerender(<Screen refusedMessages={[{ content: 'Read it', files: [plan], commandId: 'one' }]} />);

    await expect.element(box).toHaveValue('Read it');
    await expect.element(attached.getByRole('link', { name: 'Download plan.txt' })).toBeVisible();
  });

  describe('of a message taken out of the queue to be edited', () => {
    const editedMessage = { content: 'Read them', files: [plan, photo], commandId: 'one' };

    it('keeps one that is removed until the message is sent without it', async () => {
      // Arrange
      const send = vi.fn();
      await render(<Screen send={send} status="working" editedMessage={editedMessage} />);

      // Act
      await page.getByRole('button', { name: 'Remove plan.txt' }).click();
      const deletedBefore = made('DELETE');
      await sendButton.click();

      // Assert
      expect(send).toHaveBeenCalledExactlyOnceWith('Read them', { files: [photo] });
      expect(deletedBefore).toEqual([]);
      expect(made('DELETE')).toEqual([`DELETE /api/threads/a/files/${plan.id}`]);
    });

    it('says it again with all of them when the edit is cancelled', async () => {
      const send = vi.fn();
      await render(<Screen send={send} status="working" editedMessage={editedMessage} />);

      await page.getByRole('button', { name: 'Remove plan.txt' }).click();
      await page.getByRole('button', { name: 'Cancel edit' }).click();

      expect(send).toHaveBeenCalledExactlyOnceWith('Read them', { files: [plan, photo] });
      expect(made('DELETE')).toEqual([]);
    });
  });

  it('keeps the files of a message that is edited in the thread, and offers no copy of one that says nothing', async () => {
    // Arrange
    const send = vi.fn();
    const message = { id: 'one', role: 'user', content: '', files: [plan], createdAt: '2025-11-09T12:00:00Z' } as const;
    await render(<Screen send={send} entries={[message]} />);

    // Act
    await page.getByRole('button', { name: 'Edit message' }).click();
    await page.getByRole('textbox', { name: 'Edit message' }).fill('Read it');
    await userEvent.keyboard('{Enter}');

    // Assert
    expect(send).toHaveBeenCalledExactlyOnceWith('Read it', { files: [plan], rewindTo: 'one' });
    expect(page.getByRole('button', { name: 'Copy message' }).query()).toBeNull();
  });
});
