import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { MessageList } from '~/components/message-list';
import { type Conversation, noConversation } from '~/lib/conversation';

import { StubContexts } from '../utils/stub-contexts';

function conversationOf(...contents: string[]): Conversation {
  return { ...noConversation, threadId: 'a', messages: contents.map((content) => ({ role: 'assistant', content })) };
}

function Screen({ conversation }: { readonly conversation: Conversation }) {
  return (
    <div className="flex h-100 flex-col">
      <StubContexts open={{ conversation }}>
        <MessageList />
      </StubContexts>
    </div>
  );
}

describe('message-list', () => {
  it('scrolls to a new message', async () => {
    // Arrange
    const replies = Array.from({ length: 10 }, (_, index) => `Reply ${String(index)}\n${'Some text. '.repeat(40)}`);
    const screen = await render(<Screen conversation={conversationOf(...replies)} />);

    // Act
    await screen.rerender(<Screen conversation={conversationOf(...replies, 'The last one')} />);

    // Assert
    await expect.element(page.getByText('The last one', { exact: false })).toBeInViewport();
  });

  it('shows HTML the agent wrote as text', async () => {
    const { container } = await render(<Screen conversation={conversationOf('<b id="raw">bold</b>')} />);

    await expect.element(page.getByText('<b id="raw">bold</b>', { exact: false })).toBeVisible();
    expect(container.querySelector('#raw')).toBeNull();
  });

  it('shows what the agent wrote as markdown', async () => {
    await render(<Screen conversation={conversationOf('## Plan\n\n```ts\nconst a = 1;\n```')} />);

    await expect.element(page.getByRole('heading', { name: 'Plan' })).toBeVisible();
    await expect.element(page.getByText('const a = 1;')).toBeVisible();
  });

  it('links to an image the agent wrote instead of loading it', async () => {
    const { container } = await render(<Screen conversation={conversationOf('![a chart](https://example.com/chart.png)')} />);

    await expect.element(page.getByRole('link', { name: 'a chart' })).toHaveAttribute('href', 'https://example.com/chart.png');
    expect(container.querySelector('img')).toBeNull();
  });
});
