import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { MessageList } from '~/components/message-list';
import type { ThreadEntry } from '~/state/open-thread/open-thread.reducer';

import { StubContexts } from '../utils/stub-contexts';

const plan = { id: '00000000-0000-4000-8000-0000000000f1', filename: 'plan.txt', contentType: 'text/plain', size: 5 };
const entries: ThreadEntry[] = [
  { role: 'user', id: 'm1', content: 'list files', files: [plan] },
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
    expect(send).toHaveBeenCalledExactlyOnceWith('list files', { files: [plan], rewindTo: 'm1' });
    await expect.element(page.getByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });
});
