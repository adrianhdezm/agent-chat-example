import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import type { ConversationMessage } from '@agent-chat/shared';

import { MessageList } from '~/components/message-list';
import { type ConversationView, noConversationView } from '~/lib/conversation-view';

import { StubContexts } from '../utils/stub-contexts';

function reply(index: number): ConversationMessage {
  return {
    id: String(index),
    conversationId: 'a',
    role: 'assistant',
    timestamp: '2026-01-01T00:00:00Z',
    content: `Reply ${String(index)}\n\n${'Some text. '.repeat(40)}`
  };
}

function viewOf(count: number): ConversationView {
  return { ...noConversationView, conversationId: 'a', messages: Array.from({ length: count }, (_, index) => reply(index)) };
}

function Screen({ count }: { readonly count: number }) {
  return (
    <div className="flex h-100 flex-col">
      <StubContexts open={{ view: viewOf(count) }}>
        <MessageList />
      </StubContexts>
    </div>
  );
}

describe('message-list', () => {
  const viewport = () => page.getByRole('region', { name: 'Conversation' }).element();
  const distanceToEnd = () => viewport().scrollHeight - viewport().clientHeight - viewport().scrollTop;

  it('opens a conversation at its end and follows a new message', async () => {
    const screen = await render(<Screen count={10} />);
    await expect.poll(distanceToEnd).toBeLessThan(5);

    await screen.rerender(<Screen count={11} />);

    await expect.element(page.getByText('Reply 10')).toBeInViewport();
    await expect.poll(distanceToEnd).toBeLessThan(5);
  });

  it('stays where the reader scrolled to, and goes back to the end on request', async () => {
    // Arrange
    const screen = await render(<Screen count={10} />);
    await expect.poll(distanceToEnd).toBeLessThan(5);
    viewport().dispatchEvent(new WheelEvent('wheel', { deltaY: -600, bubbles: true }));
    viewport().scrollTop -= 600;
    await expect.poll(distanceToEnd).toBeGreaterThan(500);
    const position = viewport().scrollTop;

    // Act
    await screen.rerender(<Screen count={11} />);
    await new Promise((resolve) => setTimeout(resolve, 300));

    // Assert
    expect(Math.abs(viewport().scrollTop - position)).toBeLessThan(5);
    await page.getByRole('button', { name: 'Scroll to end' }).click();
    await expect.poll(distanceToEnd).toBeLessThan(5);
  });
});
