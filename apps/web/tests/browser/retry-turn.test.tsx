import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { MessageList } from '~/components/message-list';
import type { ThreadEntry } from '~/state/open-thread/open-thread.reducer';

import { StubContexts } from '../utils/stub-contexts';

const entries: ThreadEntry[] = [
  { role: 'user', id: 'm1', content: 'list files' },
  {
    role: 'turn_ended',
    outcome: 'failed',
    durationMs: 1200,
    inputTokens: 0,
    cachedInputTokens: 0,
    cacheWriteInputTokens: 0,
    outputTokens: 0
  }
];

describe('retry-turn', () => {
  it('sends the message of a failed turn again, in its place, while it is connected', async () => {
    // Arrange
    const send = vi.fn();
    const show = (isConnected: boolean) => (
      <StubContexts open={{ threadId: 'a', entries, isConnected, send }}>
        <MessageList />
      </StubContexts>
    );
    const screen = await render(show(true));

    // Act
    await page.getByRole('button', { name: 'Retry' }).click();
    await screen.rerender(show(false));

    // Assert
    expect(send).toHaveBeenCalledExactlyOnceWith('list files', 'm1');
    await expect.element(page.getByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });
});
