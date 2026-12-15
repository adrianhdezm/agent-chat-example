import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import type { Thread } from '@agent-chat/shared';

import { ThreadList } from '~/components/thread-list';
import { SidebarProvider, SidebarTrigger } from '~/components/ui/sidebar';
import { noConversation } from '~/lib/conversation';

import { StubContexts } from '../utils/stub-contexts';

const thread = (id: string, title: string): Thread => ({ id, title, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' });
const threads = [thread('a', 'Plans'), thread('b', 'Notes')];

describe('thread-list', () => {
  it('opens the thread it creates', async () => {
    const open = vi.fn();
    await render(
      <StubContexts threads={{ create: () => Promise.resolve(thread('c', 'New Thread')) }} open={{ open }}>
        <SidebarProvider>
          <ThreadList />
        </SidebarProvider>
      </StubContexts>
    );

    await page.getByRole('button', { name: 'New Thread' }).click();

    await expect.poll(() => open.mock.calls).toEqual([['c']]);
  });

  it.each([
    ['closes the open thread once it is deleted', 'Delete Plans', true, [[null]]],
    ['leaves the open thread alone when another is deleted', 'Delete Notes', true, []],
    ['keeps the open thread when deleting it fails', 'Delete Plans', false, []]
  ])('%s', async (_case, button, isDeleted, opened) => {
    // Arrange
    const open = vi.fn();
    const remove = vi.fn(() => Promise.resolve(isDeleted));
    await render(
      <StubContexts threads={{ threads, remove }} open={{ open, conversation: { ...noConversation, threadId: 'a' } }}>
        <SidebarProvider>
          <ThreadList />
        </SidebarProvider>
      </StubContexts>
    );

    // Act
    await page.getByRole('button', { name: button }).click();

    // Assert
    await expect.poll(() => remove.mock.calls.length).toBe(1);
    await Promise.resolve();
    expect(open.mock.calls).toEqual(opened);
  });

  describe('on a phone', () => {
    beforeEach(() => page.viewport(390, 800));
    afterEach(() => page.viewport(1280, 720));

    it('gets out of the way once a thread is opened', async () => {
      // Arrange
      const open = vi.fn();
      await render(
        <StubContexts threads={{ threads }} open={{ open }}>
          <SidebarProvider>
            <ThreadList />
            <SidebarTrigger />
          </SidebarProvider>
        </StubContexts>
      );
      await page.getByRole('button', { name: 'Toggle Sidebar' }).click();

      // Act
      await page.getByRole('button', { name: 'Notes', exact: true }).click();

      // Assert
      expect(open).toHaveBeenCalledExactlyOnceWith('b');
      await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
    });
  });
});
