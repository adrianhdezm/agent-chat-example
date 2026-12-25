import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { keepDraft, readDraft } from '~/helpers/thread-store.helper';
import { useThreadList, useThreadListActions } from '~/state/thread-list/thread-list.context';
import { ThreadListProvider } from '~/state/thread-list/thread-list.provider';

import { stubApi, threadOf } from '../utils/stub-api';
import { OfflineConnection } from '../utils/stub-contexts';

const plans = threadOf(1, 'Plans');
const notes = threadOf(2, 'Notes');

function Screen() {
  const { threads } = useThreadList();
  const { refresh, create, rename, remove } = useThreadListActions();
  return (
    <>
      <button onClick={() => void refresh()}>Refresh</button>
      <button onClick={() => void create()}>Create</button>
      <button onClick={() => void rename(plans.id, ' Trips ')}>Rename</button>
      <button onClick={() => void remove(plans.id)}>Remove</button>
      <output>{threads.map(({ title }) => title).join(', ')}</output>
    </>
  );
}

const Providers = ({ children }: { readonly children: ReactNode }) => (
  <OfflineConnection>
    <ThreadListProvider>{children}</ThreadListProvider>
  </OfflineConnection>
);

const titles = () => page.getByRole('status').element().textContent;
const click = (name: string) => page.getByRole('button', { name }).click();

describe('thread-list-provider', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps the latest list when an earlier request is answered last', async () => {
    // Arrange
    const requests = stubApi();
    await render(<Screen />, { wrapper: Providers });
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

  it('shows a renamed thread by the title the server kept', async () => {
    // Arrange
    const requests = stubApi();
    await render(<Screen />, { wrapper: Providers });
    await click('Refresh');
    requests[0]?.answer([plans, notes]);
    await expect.poll(titles).toBe('Plans, Notes');

    // Act
    await click('Rename');
    requests[1]?.answer({ ...plans, title: 'Trips' });

    // Assert
    await expect.poll(titles).toBe('Trips, Notes');
    expect(requests[1]?.request).toBe(`PATCH /api/threads/${plans.id}`);
  });

  it('does not bring back a thread deleted while the list was loading', async () => {
    // Arrange
    const requests = stubApi();
    await render(<Screen />, { wrapper: Providers });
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

  it('lets go of the drafts of threads that are gone, and keeps the others', async () => {
    // Arrange
    const plan = { id: '00000000-0000-4000-8000-0000000000f1', filename: 'plan.txt', contentType: 'text/plain', size: 5 };
    keepDraft(plans.id, { text: 'to a thread that is deleted elsewhere', files: [plan] });
    keepDraft(notes.id, { text: 'to one that is there', files: [plan] });
    const requests = stubApi();
    await render(<Screen />, { wrapper: Providers });

    // Act
    await click('Refresh');
    requests[0]?.answer([notes]);
    await expect.poll(titles).toBe('Notes');

    // Assert
    expect(readDraft(plans.id)).toEqual({ text: '', files: [] });
    expect(readDraft(notes.id)).toEqual({ text: 'to one that is there', files: [plan] });
  });
});
