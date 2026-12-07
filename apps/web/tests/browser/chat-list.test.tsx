import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import type { Chat } from '@agent-chat/shared';

import { ChatList } from '~/components/chat-list';
import { noConversation } from '~/lib/conversation';

import { StubContexts } from '../utils/stub-contexts';

const chat = (id: string, title: string): Chat => ({ id, title, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' });
const chats = [chat('a', 'Plans'), chat('b', 'Notes')];

describe('chat-list', () => {
  it('opens the chat it creates', async () => {
    const open = vi.fn();
    await render(
      <StubContexts chats={{ create: () => Promise.resolve(chat('c', 'New Chat')) }} open={{ open }}>
        <ChatList />
      </StubContexts>
    );

    await page.getByRole('button', { name: 'New Chat' }).click();

    await expect.poll(() => open.mock.calls).toEqual([['c']]);
  });

  it.each([
    ['closes the open chat once it is deleted', 'Delete Plans', true, [[null]]],
    ['leaves the open chat alone when another is deleted', 'Delete Notes', true, []],
    ['keeps the open chat when deleting it fails', 'Delete Plans', false, []]
  ])('%s', async (_case, button, isDeleted, opened) => {
    // Arrange
    const open = vi.fn();
    const remove = vi.fn(() => Promise.resolve(isDeleted));
    await render(
      <StubContexts chats={{ chats, remove }} open={{ open, conversation: { ...noConversation, chatId: 'a' } }}>
        <ChatList />
      </StubContexts>
    );

    // Act
    await page.getByRole('button', { name: button }).click();

    // Assert
    await expect.poll(() => remove.mock.calls.length).toBe(1);
    await Promise.resolve();
    expect(open.mock.calls).toEqual(opened);
  });
});
