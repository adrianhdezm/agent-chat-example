import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import type { Conversation } from '@agent-chat/shared';

import { ConversationList } from '~/components/conversation-list';
import { noConversationView } from '~/lib/conversation-view';

import { StubContexts } from '../utils/stub-contexts';

const conversation = (id: string, title: string): Conversation => ({
  id,
  title,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z'
});
const conversations = [conversation('a', 'Plans'), conversation('b', 'Notes')];

describe('conversation-list', () => {
  it('opens the conversation it creates', async () => {
    const open = vi.fn();
    await render(
      <StubContexts conversations={{ create: () => Promise.resolve(conversation('c', 'New Conversation')) }} open={{ open }}>
        <ConversationList />
      </StubContexts>
    );

    await page.getByRole('button', { name: 'New Conversation' }).click();

    await expect.poll(() => open.mock.calls).toEqual([['c']]);
  });

  it.each([
    ['closes the open conversation once it is deleted', 'Delete Plans', true, [[null]]],
    ['leaves the open conversation alone when another is deleted', 'Delete Notes', true, []],
    ['keeps the open conversation when deleting it fails', 'Delete Plans', false, []]
  ])('%s', async (_case, button, isDeleted, opened) => {
    // Arrange
    const open = vi.fn();
    const remove = vi.fn(() => Promise.resolve(isDeleted));
    await render(
      <StubContexts conversations={{ conversations, remove }} open={{ open, view: { ...noConversationView, conversationId: 'a' } }}>
        <ConversationList />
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
