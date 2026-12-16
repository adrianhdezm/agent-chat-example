import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { useThreadList } from '~/contexts/thread-list-context';
import { ThreadListProvider } from '~/contexts/thread-list-provider';

import { stubApi, threadOf } from '../utils/stub-api';

const plans = threadOf(1, 'Plans');
const notes = threadOf(2, 'Notes');

function Screen() {
  const { threads, refresh, create, remove } = useThreadList();
  return (
    <>
      <button onClick={() => void refresh()}>Refresh</button>
      <button onClick={() => void create()}>Create</button>
      <button onClick={() => void remove(plans.id)}>Remove</button>
      <output>{threads.map(({ title }) => title).join(', ')}</output>
    </>
  );
}

const titles = () => page.getByRole('status').element().textContent;
const click = (name: string) => page.getByRole('button', { name }).click();

describe('thread-list-provider', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps the latest list when an earlier request is answered last', async () => {
    // Arrange
    const requests = stubApi();
    await render(<Screen />, { wrapper: ThreadListProvider });
    await click('Refresh');
    await click('Refresh');

    // Act
    requests[1]?.answer([notes]);
    await expect.poll(titles).toBe('Notes');
    requests[0]?.answer([plans]);
    await new Promise((resolve) => setTimeout(resolve, 50));

    // Assert
    await expect.poll(titles).toBe('Notes');
  });

  it('loads the list again when the reader comes back to the page', async () => {
    const requests = stubApi();
    await render(<Screen />, { wrapper: ThreadListProvider });

    document.dispatchEvent(new Event('visibilitychange'));
    requests[0]?.answer([notes]);

    await expect.poll(titles).toBe('Notes');
  });

  it('does not bring back a thread deleted while the list was loading', async () => {
    // Arrange
    const requests = stubApi();
    await render(<Screen />, { wrapper: ThreadListProvider });
    await click('Refresh');
    await click('Remove');

    // Act
    requests[1]?.answer();
    await new Promise((resolve) => setTimeout(resolve, 50));
    requests[0]?.answer([plans, notes]);
    await new Promise((resolve) => setTimeout(resolve, 50));
    requests[2]?.answer([notes]);

    // Assert
    await expect.poll(titles).toBe('Notes');
  });
});
